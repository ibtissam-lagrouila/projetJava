package com.fitwell.dao;

import com.fitwell.core.db.ConnectionPool;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

public final class AdminDao {

    private static final ZoneId ZONE_ID = ZoneId.of("Africa/Casablanca");
    private static final Set<String> FREE_EMAIL_DOMAINS = Set.of(
            "gmail.com", "yahoo.com", "yahoo.fr", "hotmail.com", "hotmail.fr",
            "outlook.com", "outlook.fr", "live.com", "icloud.com", "proton.me",
            "protonmail.com", "aol.com", "mail.com"
    );

    private final ConnectionPool pool;

    public AdminDao(ConnectionPool pool) {
        this.pool = pool;
    }

    public record WeeklyCount(String label, int count) {}

    public record ActivityItem(String message, String type, Instant timestamp) {}

    public record OverviewResponse(
            int liveOffers,
            int labPostedOffers,
            int totalStudents,
            int newStudentsThisMonth,
            int totalLabs,
            int claimedLabs,
            int totalApplications,
            int pendingClaims,
            List<WeeklyCount> applicationsPerWeek,
            List<ActivityItem> recentActivity
    ) {}

    public record ClaimRequestItem(
            UUID id,
            String kind, // "CLAIM" or "LAB_SIGNUP"
            UUID labId,
            String labName,
            String city,
            String initials,
            String requesterEmail,
            int offersCount,
            boolean domainMatches,
            boolean isFreeEmail,
            String status,
            Instant createdAt
    ) {}

    public record VerifiedLabItem(
            UUID id,
            String name,
            String city,
            String domain,
            int offersCount,
            String status
    ) {}

    public record LabsClaimsResponse(
            List<ClaimRequestItem> claimRequests,
            List<VerifiedLabItem> verifiedLabs,
            boolean flagFreeEmail
    ) {}

    public record RulesResponse(
            String publicationMode,
            int confidenceThreshold,
            boolean blockDuplicates,
            boolean flagFreeEmail,
            boolean showSourceOnOffers
    ) {}

    public OverviewResponse getOverviewData() throws SQLException {
        Connection conn = pool.acquire();
        try {
            int liveOffers = queryInt(conn, "SELECT COUNT(*) FROM offers WHERE status IN ('PUBLISHED', 'ACTIVE')");
            int labPostedOffers = queryInt(conn,
                    "SELECT COUNT(*) FROM offers WHERE origin IN ('LAB_POSTED', 'INTERNAL') AND status IN ('PUBLISHED', 'ACTIVE')");
            int totalStudents = queryInt(conn, "SELECT COUNT(*) FROM student_profiles");
            int newStudentsThisMonth = queryInt(conn, """
                    SELECT COUNT(*) FROM users
                    WHERE role = 'STUDENT'
                      AND created_at >= DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Casablanca') AT TIME ZONE 'Africa/Casablanca'
                    """);
            int totalLabs = queryInt(conn, "SELECT COUNT(*) FROM labs");
            int claimedLabs = queryInt(conn, "SELECT COUNT(*) FROM labs WHERE verified = TRUE OR status = 'APPROVED'");
            int totalApplications = queryInt(conn, "SELECT COUNT(*) FROM applications");

            int pendingClaimRequests = queryInt(conn, "SELECT COUNT(*) FROM claim_requests WHERE status = 'PENDING'");
            int pendingLabSignups = queryInt(conn, "SELECT COUNT(*) FROM labs WHERE status = 'PENDING'");
            int pendingClaims = pendingClaimRequests + pendingLabSignups;

            // Applications per week for the last 8 weeks (W1 oldest .. W8 current week)
            Map<Integer, Integer> weekBuckets = new HashMap<>();
            LocalDate today = LocalDate.now(ZONE_ID);
            LocalDate currentWeekStart = today.with(java.time.DayOfWeek.MONDAY);
            String weeklySql = """
                    SELECT created_at FROM applications
                    WHERE created_at >= ?
                    """;
            Instant eightWeeksAgo = currentWeekStart.minusWeeks(7).atStartOfDay(ZONE_ID).toInstant();
            try (PreparedStatement ps = conn.prepareStatement(weeklySql)) {
                ps.setTimestamp(1, Timestamp.from(eightWeeksAgo));
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Timestamp ts = rs.getTimestamp("created_at");
                        if (ts == null) continue;
                        LocalDate d = ts.toInstant().atZone(ZONE_ID).toLocalDate();
                        long daysDiff = java.time.temporal.ChronoUnit.DAYS.between(currentWeekStart.minusWeeks(7), d);
                        int bucket = (int) Math.floor(daysDiff / 7.0);
                        if (bucket >= 0 && bucket < 8) {
                            weekBuckets.merge(bucket, 1, Integer::sum);
                        }
                    }
                }
            }
            List<WeeklyCount> applicationsPerWeek = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                applicationsPerWeek.add(new WeeklyCount("W" + (i + 1), weekBuckets.getOrDefault(i, 0)));
            }

            // Real activity feed combining extraction_runs, recent offers, claim_requests, audit_logs
            List<ActivityItem> activity = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT s.name, er.status, er.items_found, er.started_at
                    FROM extraction_runs er
                    JOIN sources s ON er.source_id = s.id
                    ORDER BY er.started_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String status = rs.getString("status");
                    int items = rs.getInt("items_found");
                    String name = rs.getString("name");
                    Timestamp ts = rs.getTimestamp("started_at");
                    String msg = "FAILING".equalsIgnoreCase(status)
                            ? "Source " + name + " returned an extraction error"
                            : "Ingestion finished for " + name + ": " + items + " offer(s) found";
                    activity.add(new ActivityItem(msg, "SOURCE_RUN", ts != null ? ts.toInstant() : Instant.now()));
                }
            }
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT o.title, COALESCE(l.name, o.employer, 'Partner') AS owner_name, o.created_at
                    FROM offers o
                    LEFT JOIN labs l ON o.lab_id = l.id
                    ORDER BY o.created_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp ts = rs.getTimestamp("created_at");
                    activity.add(new ActivityItem(
                            rs.getString("owner_name") + " published \"" + rs.getString("title") + "\"",
                            "OFFER_PUBLISHED",
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT action, resource_type, created_at
                    FROM audit_logs
                    WHERE action IN ('LAB_APPROVED', 'LAB_REJECTED', 'CLAIM_APPROVED', 'CLAIM_REJECTED', 'RULES_UPDATED')
                    ORDER BY created_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp ts = rs.getTimestamp("created_at");
                    activity.add(new ActivityItem(
                            humanizeAction(rs.getString("action")),
                            "AUDIT",
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }
            activity.sort(Comparator.comparing(ActivityItem::timestamp).reversed());
            if (activity.size() > 6) {
                activity = activity.subList(0, 6);
            }

            return new OverviewResponse(
                    liveOffers,
                    labPostedOffers,
                    totalStudents,
                    newStudentsThisMonth,
                    totalLabs,
                    claimedLabs,
                    totalApplications,
                    pendingClaims,
                    applicationsPerWeek,
                    activity
            );
        } finally {
            pool.release(conn);
        }
    }

    public LabsClaimsResponse getLabsAndClaims() throws SQLException {
        Connection conn = pool.acquire();
        try {
            Map<String, String> rules = loadRulesMap(conn);
            boolean flagFreeEmail = !"false".equalsIgnoreCase(rules.get("flag_free_email"));

            List<ClaimRequestItem> claims = new ArrayList<>();

            // 1. Explicit claim_requests table
            String claimSql = """
                    SELECT cr.id, cr.lab_id, l.name, l.city, cr.requester_email, cr.domain_matches, cr.status, cr.created_at,
                           GREATEST(
                               (SELECT COUNT(*) FROM claim_request_offers cro WHERE cro.claim_request_id = cr.id),
                               (SELECT COUNT(*) FROM offers o WHERE o.lab_id = l.id)
                           ) AS offers_count
                    FROM claim_requests cr
                    JOIN labs l ON cr.lab_id = l.id
                    WHERE cr.status = 'PENDING'
                    ORDER BY cr.created_at DESC
                    """;
            Set<UUID> labIdsInClaims = new HashSet<>();
            try (PreparedStatement ps = conn.prepareStatement(claimSql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    UUID labId = (UUID) rs.getObject("lab_id");
                    labIdsInClaims.add(labId);
                    String name = rs.getString("name");
                    String email = rs.getString("requester_email");
                    boolean isFree = isFreeEmail(email);
                    Timestamp ts = rs.getTimestamp("created_at");
                    claims.add(new ClaimRequestItem(
                            (UUID) rs.getObject("id"),
                            "CLAIM",
                            labId,
                            name,
                            rs.getString("city"),
                            initials(name),
                            email,
                            rs.getInt("offers_count"),
                            !isFree && rs.getBoolean("domain_matches"),
                            isFree,
                            rs.getString("status"),
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }

            // 2. Also surface labs waiting for verification (status = 'PENDING')
            String pendingLabsSql = """
                    SELECT l.id, l.name, l.city, l.website, l.status, l.created_at,
                           (SELECT u.email FROM lab_members lm JOIN users u ON lm.user_id = u.id WHERE lm.lab_id = l.id ORDER BY lm.created_at ASC LIMIT 1) AS requester_email,
                           (SELECT COUNT(*) FROM offers o WHERE o.lab_id = l.id) AS offers_count
                    FROM labs l
                    WHERE l.status = 'PENDING'
                    ORDER BY l.created_at DESC
                    """;
            try (PreparedStatement ps = conn.prepareStatement(pendingLabsSql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    UUID labId = (UUID) rs.getObject("id");
                    if (labIdsInClaims.contains(labId)) continue;
                    String name = rs.getString("name");
                    String email = rs.getString("requester_email");
                    boolean isFree = isFreeEmail(email);
                    boolean domainMatches = !isFree && emailMatchesWebsite(email, rs.getString("website"));
                    Timestamp ts = rs.getTimestamp("created_at");
                    claims.add(new ClaimRequestItem(
                            labId,
                            "LAB_SIGNUP",
                            labId,
                            name,
                            rs.getString("city"),
                            initials(name),
                            email != null ? email : "pending@lab",
                            rs.getInt("offers_count"),
                            domainMatches,
                            isFree,
                            rs.getString("status"),
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }

            // 3. Verified / approved labs
            List<VerifiedLabItem> verified = new ArrayList<>();
            String verifiedSql = """
                    SELECT l.id, l.name, l.city, l.domain, l.status,
                           (SELECT COUNT(*) FROM offers o WHERE o.lab_id = l.id) AS offers_count
                    FROM labs l
                    WHERE l.verified = TRUE OR l.status = 'APPROVED'
                    ORDER BY offers_count DESC, l.name ASC
                    """;
            try (PreparedStatement ps = conn.prepareStatement(verifiedSql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    verified.add(new VerifiedLabItem(
                            (UUID) rs.getObject("id"),
                            rs.getString("name"),
                            rs.getString("city"),
                            rs.getString("domain"),
                            rs.getInt("offers_count"),
                            rs.getString("status")
                    ));
                }
            }

            return new LabsClaimsResponse(claims, verified, flagFreeEmail);
        } finally {
            pool.release(conn);
        }
    }

    public boolean approveClaimOrLab(UUID id, String kind, UUID actorUserId) throws SQLException {
        Connection conn = pool.acquire();
        try {
            boolean originalAuto = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                boolean updated;
                if ("CLAIM".equalsIgnoreCase(kind)) {
                    UUID labId = null;
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE claim_requests SET status = 'APPROVED' WHERE id = ? AND status = 'PENDING' RETURNING lab_id")) {
                        ps.setObject(1, id);
                        try (ResultSet rs = ps.executeQuery()) {
                            if (rs.next()) labId = (UUID) rs.getObject("lab_id");
                        }
                    }
                    if (labId == null) {
                        conn.rollback();
                        return false;
                    }
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE labs SET verified = TRUE, status = 'APPROVED' WHERE id = ?")) {
                        ps.setObject(1, labId);
                        ps.executeUpdate();
                    }
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE offers SET lab_id = ? WHERE id IN (SELECT offer_id FROM claim_request_offers WHERE claim_request_id = ?)")) {
                        ps.setObject(1, labId);
                        ps.setObject(2, id);
                        ps.executeUpdate();
                    }
                    insertAuditLog(conn, actorUserId, "CLAIM_APPROVED", "CLAIM_REQUEST", id.toString());
                    updated = true;
                } else {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE labs SET verified = TRUE, status = 'APPROVED' WHERE id = ?")) {
                        ps.setObject(1, id);
                        updated = ps.executeUpdate() > 0;
                    }
                    if (updated) {
                        insertAuditLog(conn, actorUserId, "LAB_APPROVED", "LAB", id.toString());
                    }
                }
                conn.commit();
                return updated;
            } catch (SQLException e) {
                conn.rollback();
                throw e;
            } finally {
                conn.setAutoCommit(originalAuto);
            }
        } finally {
            pool.release(conn);
        }
    }

    public boolean rejectClaimOrLab(UUID id, String kind, UUID actorUserId) throws SQLException {
        Connection conn = pool.acquire();
        try {
            boolean updated;
            if ("CLAIM".equalsIgnoreCase(kind)) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE claim_requests SET status = 'REJECTED' WHERE id = ? AND status = 'PENDING'")) {
                    ps.setObject(1, id);
                    updated = ps.executeUpdate() > 0;
                }
                if (updated) insertAuditLog(conn, actorUserId, "CLAIM_REJECTED", "CLAIM_REQUEST", id.toString());
            } else {
                try (PreparedStatement ps = conn.prepareStatement(
                        "UPDATE labs SET verified = FALSE, status = 'REJECTED' WHERE id = ?")) {
                    ps.setObject(1, id);
                    updated = ps.executeUpdate() > 0;
                }
                if (updated) insertAuditLog(conn, actorUserId, "LAB_REJECTED", "LAB", id.toString());
            }
            return updated;
        } finally {
            pool.release(conn);
        }
    }

    public RulesResponse getRules() throws SQLException {
        Connection conn = pool.acquire();
        try {
            Map<String, String> map = loadRulesMap(conn);
            String mode = map.getOrDefault("publication_mode", "ABOVE_THRESHOLD");
            int threshold = Math.max(50, Math.min(100, parseIntOrDefault(map.get("confidence_threshold"), 95)));
            boolean blockDuplicates = !"false".equalsIgnoreCase(map.get("block_duplicates"));
            boolean flagFreeEmail = !"false".equalsIgnoreCase(map.get("flag_free_email"));
            boolean showSource = "true".equalsIgnoreCase(map.get("show_source_on_offers"));

            return new RulesResponse(mode, threshold, blockDuplicates, flagFreeEmail, showSource);
        } finally {
            pool.release(conn);
        }
    }

    public RulesResponse saveRules(Map<String, String> updates, UUID actorUserId) throws SQLException {
        Set<String> allowedKeys = Set.of(
                "publication_mode", "confidence_threshold", "block_duplicates",
                "flag_free_email", "show_source_on_offers"
        );
        Connection conn = pool.acquire();
        try {
            String sql = """
                    INSERT INTO platform_rules (rule_key, rule_value, updated_at)
                    VALUES (?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT (rule_key) DO UPDATE
                    SET rule_value = EXCLUDED.rule_value, updated_at = CURRENT_TIMESTAMP
                    """;
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                for (Map.Entry<String, String> e : updates.entrySet()) {
                    if (!allowedKeys.contains(e.getKey()) || e.getValue() == null) continue;
                    ps.setString(1, e.getKey());
                    ps.setString(2, e.getValue().trim());
                    ps.executeUpdate();
                }
            }
            insertAuditLog(conn, actorUserId, "RULES_UPDATED", "PLATFORM_RULES", "global");
        } finally {
            pool.release(conn);
        }
        return getRules();
    }

    public int getConfidenceThreshold() throws SQLException {
        Connection conn = pool.acquire();
        try {
            Map<String, String> rules = loadRulesMap(conn);
            return Math.max(50, Math.min(100, parseIntOrDefault(rules.get("confidence_threshold"), 95)));
        } finally {
            pool.release(conn);
        }
    }

    private Map<String, String> loadRulesMap(Connection conn) throws SQLException {
        Map<String, String> map = new HashMap<>();
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT rule_key, rule_value FROM platform_rules")) {
            while (rs.next()) {
                map.put(rs.getString("rule_key"), rs.getString("rule_value"));
            }
        }
        return map;
    }

    private int queryInt(Connection conn, String sql) throws SQLException {
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getInt(1) : 0;
        }
    }

    private void insertAuditLog(Connection conn, UUID userId, String action, String resourceType, String resourceId) {
        String sql = "INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, created_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, UUID.randomUUID());
            if (userId != null) ps.setObject(2, userId);
            else ps.setNull(2, Types.OTHER);
            ps.setString(3, action);
            ps.setString(4, resourceType);
            ps.setString(5, resourceId);
            ps.executeUpdate();
        } catch (SQLException ignored) {}
    }

    private static int parseIntOrDefault(String value, int fallback) {
        if (value == null || value.isBlank()) return fallback;
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static boolean isFreeEmail(String email) {
        if (email == null || !email.contains("@")) return false;
        String domain = email.substring(email.indexOf('@') + 1).toLowerCase(Locale.ROOT).trim();
        return FREE_EMAIL_DOMAINS.contains(domain);
    }

    private static boolean emailMatchesWebsite(String email, String website) {
        if (email == null || !email.contains("@")) return false;
        String emailDomain = email.substring(email.indexOf('@') + 1).toLowerCase(Locale.ROOT).trim();
        if (emailDomain.endsWith(".ma") || emailDomain.endsWith(".edu") || emailDomain.contains("univ")) {
            if (website == null || website.isBlank()) return true;
        }
        if (website == null || website.isBlank()) return false;
        return website.toLowerCase(Locale.ROOT).contains(emailDomain);
    }

    private static String initials(String name) {
        if (name == null || name.isBlank()) return "LB";
        String[] parts = name.trim().split("\\s+");
        if (parts.length >= 2) {
            return (parts[0].substring(0, 1) + parts[1].substring(0, 1)).toUpperCase(Locale.ROOT);
        }
        return name.substring(0, Math.min(2, name.length())).toUpperCase(Locale.ROOT);
    }

    private static String humanizeAction(String action) {
        return switch (action) {
            case "LAB_APPROVED" -> "Laboratory account verified and approved";
            case "LAB_REJECTED" -> "Laboratory verification request declined";
            case "CLAIM_APPROVED" -> "Laboratory claim request approved";
            case "CLAIM_REJECTED" -> "Laboratory claim request declined";
            case "RULES_UPDATED" -> "Platform automation rules updated";
            default -> action;
        };
    }
}
