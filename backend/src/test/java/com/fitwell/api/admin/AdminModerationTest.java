package com.fitwell.api.admin;

import com.fitwell.api.student.OfferHandler;
import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.HttpStatus;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.http.Router;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.middleware.ErrorHandlingMiddleware;
import com.fitwell.core.middleware.RoleGuardMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.core.security.PasswordHasher;
import com.fitwell.dao.*;
import com.fitwell.model.dto.AuthDtos.LoginRequest;
import com.fitwell.model.dto.OfferDtos.ScoreBreakdown;
import com.fitwell.model.entity.User;
import com.fitwell.model.enums.LabRole;
import com.fitwell.model.enums.Role;
import com.fitwell.service.AuditService;
import com.fitwell.service.AuthService;
import com.fitwell.service.MatchingService;
import com.fitwell.service.QueryParserService;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AdminModerationTest {

    private RequestContext mockContext(String method, String path, Map<String, String> pathParams,
                                       String jsonBody, AuthContext auth) {
        HttpExchange exchange = mock(HttpExchange.class);
        when(exchange.getRequestMethod()).thenReturn(method);
        when(exchange.getRequestURI()).thenReturn(URI.create(path));
        when(exchange.getRequestHeaders()).thenReturn(new Headers());
        when(exchange.getRemoteAddress()).thenReturn(new InetSocketAddress("127.0.0.1", 8080));
        byte[] bodyBytes = jsonBody != null ? jsonBody.getBytes(StandardCharsets.UTF_8) : new byte[0];
        when(exchange.getRequestBody()).thenReturn(new ByteArrayInputStream(bodyBytes));

        RequestContext ctx = new RequestContext(exchange, pathParams, Collections.singleton("127.0.0.1"));
        if (auth != null) {
            ctx.setAttribute(AuthMiddleware.AUTH_ATTRIBUTE, auth);
        }
        return ctx;
    }

    private User user(Role role, boolean isActive, String passwordHash) {
        return new User(UUID.randomUUID(), "user@fitwell.ma", passwordHash, "salt",
                role, Instant.now(), isActive, Instant.now(), Instant.now());
    }

    @Test
    @DisplayName("Non-admin roles cannot access admin overview, labs-claims, or offers routes")
    void nonAdminBlockedFromAdminRoutes() throws Exception {
        Router router = new Router();
        router.use(new ErrorHandlingMiddleware());
        RoleGuardMiddleware adminGuard = new RoleGuardMiddleware(Role.ADMIN);

        router.get("/api/admin/overview", ctx -> HttpResponse.ok(Map.of("ok", true)), adminGuard);
        router.get("/api/admin/labs-claims", ctx -> HttpResponse.ok(Map.of("ok", true)), adminGuard);
        router.get("/api/admin/offers", ctx -> HttpResponse.ok(Map.of("ok", true)), adminGuard);

        AuthContext studentAuth = new AuthContext(user(Role.STUDENT, true, "h"), null, null);
        AuthContext labAuth = new AuthContext(user(Role.LAB, true, "h"), UUID.randomUUID(), LabRole.HR);
        AuthContext adminAuth = new AuthContext(user(Role.ADMIN, true, "h"), null, null);

        for (String path : List.of("/api/admin/overview", "/api/admin/labs-claims", "/api/admin/offers")) {
            assertEquals(HttpStatus.UNAUTHORIZED,
                    router.dispatch(mockContext("GET", path, Map.of(), null, null)).getStatus());
            assertEquals(HttpStatus.FORBIDDEN,
                    router.dispatch(mockContext("GET", path, Map.of(), null, studentAuth)).getStatus());
            assertEquals(HttpStatus.FORBIDDEN,
                    router.dispatch(mockContext("GET", path, Map.of(), null, labAuth)).getStatus());
            assertEquals(HttpStatus.OK,
                    router.dispatch(mockContext("GET", path, Map.of(), null, adminAuth)).getStatus());
        }
    }

    @Test
    @DisplayName("AdminHandler requires non-blank reason to hide an offer")
    void reasonRequiredForHideOffer() throws Exception {
        AdminDao adminDao = mock(AdminDao.class);
        AdminHandler handler = new AdminHandler(adminDao);
        UUID targetId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        User admin = new User(actorId, "admin@fitwell.ma", "h", "s", Role.ADMIN,
                Instant.now(), true, Instant.now(), Instant.now());
        AuthContext adminAuth = new AuthContext(admin, null, null);

        HttpResponse hideEmpty = handler.hideOffer(
                mockContext("POST", "/api/admin/offers/" + targetId + "/hide",
                        Map.of("id", targetId.toString()), "{\"reason\":\"   \"}", adminAuth));
        assertEquals(HttpStatus.BAD_REQUEST, hideEmpty.getStatus());
        verify(adminDao, never()).hideOffer(any(), any(), any());

        when(adminDao.hideOffer(eq(targetId), eq("Duplicate posting"), eq(actorId))).thenReturn(true);
        HttpResponse hideOk = handler.hideOffer(
                mockContext("POST", "/api/admin/offers/" + targetId + "/hide",
                        Map.of("id", targetId.toString()), "{\"reason\":\"Duplicate posting\"}", adminAuth));
        assertEquals(HttpStatus.OK, hideOk.getStatus());
        verify(adminDao).hideOffer(targetId, "Duplicate posting", actorId);
    }

    @Test
    @DisplayName("AdminHandler returns 404 when suspend/reactivate target does not exist")
    void suspendAndReactivateReturn404WhenMissing() throws Exception {
        AdminDao adminDao = mock(AdminDao.class);
        AdminHandler handler = new AdminHandler(adminDao);
        UUID id = UUID.randomUUID();
        AuthContext adminAuth = new AuthContext(user(Role.ADMIN, true, "h"), null, null);

        when(adminDao.suspendLab(eq(id), anyString(), any())).thenReturn(false);
        when(adminDao.reactivateLab(eq(id), any())).thenReturn(false);
        when(adminDao.suspendStudent(eq(id), anyString(), any())).thenReturn(false);
        when(adminDao.reactivateStudent(eq(id), any())).thenReturn(false);

        assertEquals(HttpStatus.NOT_FOUND, handler.suspendLab(
                mockContext("POST", "/api/admin/labs/" + id + "/suspend",
                        Map.of("id", id.toString()), "{\"reason\":\"Policy\"}", adminAuth)).getStatus());
        assertEquals(HttpStatus.NOT_FOUND, handler.reactivateLab(
                mockContext("POST", "/api/admin/labs/" + id + "/reactivate",
                        Map.of("id", id.toString()), null, adminAuth)).getStatus());
        assertEquals(HttpStatus.NOT_FOUND, handler.suspendStudent(
                mockContext("POST", "/api/admin/students/" + id + "/suspend",
                        Map.of("id", id.toString()), "{\"reason\":\"Abuse\"}", adminAuth)).getStatus());
        assertEquals(HttpStatus.NOT_FOUND, handler.reactivateStudent(
                mockContext("POST", "/api/admin/students/" + id + "/reactivate",
                        Map.of("id", id.toString()), null, adminAuth)).getStatus());
    }

    @Test
    @DisplayName("Hidden offer returns 404 to student on detail view, 200 to admin")
    void hiddenOfferReturns404ToStudentButAccessibleToAdmin() throws Exception {
        OfferDao offerDao = mock(OfferDao.class);
        StudentProfileDao profileDao = mock(StudentProfileDao.class);
        MatchingService matchingService = mock(MatchingService.class);
        QueryParserService queryParser = mock(QueryParserService.class);
        OfferHandler handler = new OfferHandler(offerDao, profileDao, matchingService, queryParser);

        UUID offerId = UUID.randomUUID();
        OfferDao.OfferRecord offerRecord = new OfferDao.OfferRecord(
                offerId, UUID.randomUUID(), "BioLab", "USMBA", "Fes",
                "RNA-seq internship", "Bioinformatics", 5,
                LocalDate.now().plusMonths(1), "Fes", "PAID", "3000 DH",
                "Analyze RNA-seq data", List.of("Build pipeline"), 1,
                "PUBLISHED", "LAB_POSTED", null, null,
                LocalDate.now().plusMonths(2), 60L, List.of(),
                "1 Mar 2027", Instant.now()
        );

        when(offerDao.findOfferById(offerId)).thenReturn(Optional.of(offerRecord));
        when(offerDao.checkOfferAccessibleToStudent(offerId)).thenReturn(Optional.of(false));
        when(profileDao.findFullProfileByUserId(any())).thenReturn(Optional.empty());
        when(matchingService.computeScore(any(), eq(offerRecord))).thenReturn(
                new ScoreBreakdown(80, "Strong match", 80, 80, 80, "Good match", List.of(), List.of()));

        AuthContext studentAuth = new AuthContext(user(Role.STUDENT, true, "h"), null, null);
        HttpResponse studentResp = handler.getOfferById(
                mockContext("GET", "/api/student/offers/" + offerId,
                        Map.of("id", offerId.toString()), null, studentAuth));
        assertEquals(HttpStatus.NOT_FOUND, studentResp.getStatus());

        AuthContext adminAuth = new AuthContext(user(Role.ADMIN, true, "h"), null, null);
        HttpResponse adminResp = handler.getOfferById(
                mockContext("GET", "/api/student/offers/" + offerId,
                        Map.of("id", offerId.toString()), null, adminAuth));
        assertEquals(HttpStatus.OK, adminResp.getStatus());
    }

    @Test
    @DisplayName("Applying to a hidden or suspended-lab offer returns 403 Forbidden; missing offer returns 404")
    void applyToHiddenOfferReturns403AndMissingReturns404() throws Exception {
        OfferDao offerDao = mock(OfferDao.class);
        StudentProfileDao profileDao = mock(StudentProfileDao.class);
        OfferHandler handler = new OfferHandler(offerDao, profileDao,
                mock(MatchingService.class), mock(QueryParserService.class));

        UUID offerId = UUID.randomUUID();
        User student = user(Role.STUDENT, true, "h");
        AuthContext studentAuth = new AuthContext(student, null, null);
        StudentProfileDao.StudentFullProfile profile = mock(StudentProfileDao.StudentFullProfile.class);
        when(profileDao.findFullProfileByUserId(student.id())).thenReturn(Optional.of(profile));

        String body = "{\"offerId\":\"" + offerId + "\",\"confirmed\":true,\"coverLetter\":\"Hi\"}";

        when(offerDao.checkOfferAccessibleToStudent(offerId)).thenReturn(Optional.of(false));
        HttpResponse hiddenResp = handler.applyToOffer(
                mockContext("POST", "/api/student/applications", Map.of(), body, studentAuth));
        assertEquals(HttpStatus.FORBIDDEN, hiddenResp.getStatus());
        verify(offerDao, never()).submitApplication(any(), any(), any(), anyBoolean(), anyBoolean(), any());

        when(offerDao.checkOfferAccessibleToStudent(offerId)).thenReturn(Optional.empty());
        HttpResponse missingResp = handler.applyToOffer(
                mockContext("POST", "/api/student/applications", Map.of(), body, studentAuth));
        assertEquals(HttpStatus.NOT_FOUND, missingResp.getStatus());
    }

    @Test
    @DisplayName("Suspended user cannot log in and throws SecurityException")
    void suspendedUserCannotLogin() throws Exception {
        UserDao userDao = mock(UserDao.class);
        SessionDao sessionDao = mock(SessionDao.class);
        AuthService authService = new AuthService(
                userDao, sessionDao, mock(StudentProfileDao.class),
                mock(LabDao.class), mock(LabMemberDao.class),
                mock(AllowedUniversityDao.class), mock(AuditService.class));

        String rawPassword = "ValidPassword2026!";
        String hashed = PasswordHasher.hashPassword(rawPassword);
        User suspended = new User(UUID.randomUUID(), "blocked@univ-casa.ma", hashed, "salt",
                Role.STUDENT, Instant.now(), false, Instant.now(), Instant.now());

        when(userDao.findByEmail("blocked@univ-casa.ma")).thenReturn(Optional.of(suspended));

        SecurityException ex = assertThrows(SecurityException.class,
                () -> authService.login(new LoginRequest("blocked@univ-casa.ma", rawPassword), "127.0.0.1"));
        assertTrue(ex.getMessage().toLowerCase().contains("suspended"));
        verify(userDao).recordLoginAttempt("blocked@univ-casa.ma", "127.0.0.1", false);
        verify(sessionDao, never()).createSession(any(), any(), any());
    }
}
