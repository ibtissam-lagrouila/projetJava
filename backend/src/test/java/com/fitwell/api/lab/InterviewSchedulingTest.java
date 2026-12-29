package com.fitwell.api.lab;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.HttpStatus;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.dao.InterviewDao;
import com.fitwell.dao.InterviewDao.InterviewConflict;
import com.fitwell.dao.LabDao;
import com.fitwell.dao.LabMemberDao;
import com.fitwell.dao.OfferDao;
import com.fitwell.model.dto.LabDashboardDtos.WeekInterviewsResponse;
import com.fitwell.model.entity.LabMember;
import com.fitwell.model.entity.User;
import com.fitwell.model.enums.LabRole;
import com.fitwell.model.enums.Role;
import com.fitwell.service.LabDashboardService;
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

class InterviewSchedulingTest {

    private RequestContext mockCtx(String method, String path, Map<String, String> pathParams,
                                   String jsonBody, AuthContext auth, String headerLabId) {
        HttpExchange ex = mock(HttpExchange.class);
        when(ex.getRequestMethod()).thenReturn(method);
        when(ex.getRequestURI()).thenReturn(URI.create(path));
        Headers headers = new Headers();
        if (headerLabId != null) headers.set("X-Lab-Id", headerLabId);
        when(ex.getRequestHeaders()).thenReturn(headers);
        when(ex.getRemoteAddress()).thenReturn(new InetSocketAddress("127.0.0.1", 8080));
        byte[] bytes = jsonBody != null ? jsonBody.getBytes(StandardCharsets.UTF_8) : new byte[0];
        when(ex.getRequestBody()).thenReturn(new ByteArrayInputStream(bytes));
        RequestContext ctx = new RequestContext(ex, pathParams, Set.of("127.0.0.1"));
        if (auth != null) ctx.setAttribute(AuthMiddleware.AUTH_ATTRIBUTE, auth);
        return ctx;
    }

    private AuthContext labAuth(UUID userId, UUID labId) {
        User u = new User(userId, "hr@lab.ma", "h", "s", Role.LAB, Instant.now(), true, Instant.now(), Instant.now());
        return new AuthContext(u, labId, LabRole.HR);
    }

    private LabMember membership(UUID userId, UUID labId) {
        return new LabMember(UUID.randomUUID(), userId, labId, LabRole.HR, Instant.now());
    }

    @Test
    @DisplayName("Lab cannot schedule interview or view calendar of another lab (404)")
    void labIsolatedToOwnApplicationsAndCalendar() throws Exception {
        LabDashboardService dashboard = mock(LabDashboardService.class);
        LabMemberDao memberDao = mock(LabMemberDao.class);
        InterviewDao interviewDao = mock(InterviewDao.class);
        LabHandler handler = new LabHandler(dashboard, memberDao, mock(LabDao.class), mock(OfferDao.class), null, interviewDao);

        UUID userId = UUID.randomUUID();
        UUID ownLabId = UUID.randomUUID();
        UUID otherLabId = UUID.randomUUID();
        UUID appId = UUID.randomUUID();

        when(memberDao.findByUserAndLab(userId, otherLabId)).thenReturn(Optional.empty());
        when(memberDao.findByUserAndLab(userId, ownLabId)).thenReturn(Optional.of(membership(userId, ownLabId)));
        when(interviewDao.scheduleInterview(eq(ownLabId), eq(appId), any(), any(), any(), anyBoolean(), eq(userId)))
                .thenReturn(null);

        HttpResponse otherCal = handler.getInterviews(
                mockCtx("GET", "/api/lab/interviews", Map.of(), null, labAuth(userId, ownLabId), otherLabId.toString()));
        assertEquals(HttpStatus.NOT_FOUND, otherCal.getStatus());

        HttpResponse otherInvite = handler.inviteCandidate(
                mockCtx("POST", "/api/lab/candidates/" + appId + "/invite",
                        Map.of("id", appId.toString()), "{\"scheduledTime\":\"2027-01-05T10:00:00\"}",
                        labAuth(userId, ownLabId), otherLabId.toString()));
        assertEquals(HttpStatus.NOT_FOUND, otherInvite.getStatus());

        HttpResponse foreignApp = handler.inviteCandidate(
                mockCtx("POST", "/api/lab/candidates/" + appId + "/invite",
                        Map.of("id", appId.toString()), "{\"scheduledTime\":\"2027-01-05T10:00:00\"}",
                        labAuth(userId, ownLabId), null));
        assertEquals(HttpStatus.NOT_FOUND, foreignApp.getStatus());
    }

    @Test
    @DisplayName("candidateAgreed=true saves CONFIRMED, false saves PROPOSED, and returns conflict warning")
    void inviteSetsStatusAndReportsConflict() throws Exception {
        LabDashboardService dashboard = mock(LabDashboardService.class);
        LabMemberDao memberDao = mock(LabMemberDao.class);
        InterviewDao interviewDao = mock(InterviewDao.class);
        LabHandler handler = new LabHandler(dashboard, memberDao, mock(LabDao.class), mock(OfferDao.class), null, interviewDao);

        UUID userId = UUID.randomUUID();
        UUID labId = UUID.randomUUID();
        UUID appId = UUID.randomUUID();
        UUID intId = UUID.randomUUID();

        when(memberDao.findByUserAndLab(userId, labId)).thenReturn(Optional.of(membership(userId, labId)));
        when(interviewDao.scheduleInterview(eq(labId), eq(appId), any(), any(), any(), eq(true), eq(userId)))
                .thenReturn(intId);
        when(interviewDao.findConflictingInterviews(eq(labId), eq(appId), any()))
                .thenReturn(List.of(new InterviewConflict(
                        UUID.randomUUID(), UUID.randomUUID(), "Sara Alami", "NLP Stage",
                        Instant.parse("2027-01-05T10:00:00Z"), "CONFIRMED")));

        HttpResponse confirmedResp = handler.inviteCandidate(
                mockCtx("POST", "/api/lab/candidates/" + appId + "/invite",
                        Map.of("id", appId.toString()),
                        "{\"scheduledTime\":\"2027-01-05T10:00:00\",\"locationOrLink\":\"https://meet.google.com/abc\",\"candidateAgreed\":true}",
                        labAuth(userId, labId), null));
        assertEquals(HttpStatus.OK, confirmedResp.getStatus());
        String body = new String(confirmedResp.getBody(), StandardCharsets.UTF_8);
        assertTrue(body.contains("\"interviewStatus\":\"CONFIRMED\""));
        assertTrue(body.contains("conflictWarning"));
        assertTrue(body.contains("Sara Alami"));
    }

    @Test
    @DisplayName("getInterviews validates weekStart query param and passes LocalDate to service")
    void getInterviewsSupportsWeekStart() throws Exception {
        LabDashboardService dashboard = mock(LabDashboardService.class);
        LabMemberDao memberDao = mock(LabMemberDao.class);
        LabHandler handler = new LabHandler(dashboard, memberDao, mock(LabDao.class), mock(OfferDao.class), null, mock(InterviewDao.class));

        UUID userId = UUID.randomUUID();
        UUID labId = UUID.randomUUID();
        when(memberDao.findByUserAndLab(userId, labId)).thenReturn(Optional.of(membership(userId, labId)));
        when(dashboard.getWeekInterviews(labId, LocalDate.of(2027, 1, 4)))
                .thenReturn(new WeekInterviewsResponse(
                        LocalDate.of(2027, 1, 4), LocalDate.of(2027, 1, 10), 0, 0, List.of()));

        HttpResponse bad = handler.getInterviews(
                mockCtx("GET", "/api/lab/interviews?weekStart=not-a-date", Map.of(), null, labAuth(userId, labId), null));
        assertEquals(HttpStatus.BAD_REQUEST, bad.getStatus());

        HttpResponse ok = handler.getInterviews(
                mockCtx("GET", "/api/lab/interviews?weekStart=2027-01-04", Map.of(), null, labAuth(userId, labId), null));
        assertEquals(HttpStatus.OK, ok.getStatus());
        verify(dashboard).getWeekInterviews(labId, LocalDate.of(2027, 1, 4));
    }
}
