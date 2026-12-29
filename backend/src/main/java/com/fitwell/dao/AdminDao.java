package com.fitwell.dao;

import com.fitwell.core.db.ConnectionPool;

import java.sql.*;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;

public final class AdminDao {

    private static final ZoneId ZONE_ID = ZoneId.of("Africa/Casablanca");

    private final ConnectionPool pool;

    public AdminDao(ConnectionPool pool) {
        this.pool = pool;
    }

    // --- Overview DTOs ---
    public record WeeklyCount(String label, int count) {}

    public record ActivityItem(String message, String type, Instant timestamp) {}

    public record OverviewResponse(
            int openOffers,
            int totalStudents,
            int newStudentsThisMonth,
            int totalLabs,
            int approvedLabs,
            int totalApplications,
            int attentionOffersCount,
            int expiredOffersCount,
            int incompleteOffersCount,
            List<WeeklyCount> applicationsPerWeek,
            List<ActivityItem> recentActivity
    ) {}

    // --- Labs and students DTOs ---
    public record AdminLabItem(
            UUID id,
            String name,
            String city,
            String initials,
            String domain,
            String contactEmail,
            int offersCount,
            int membersCount,
            String status,
            String rejectionReason,
            String suspensionReason,
            Instant createdAt
    ) {}

    public record AdminStudentItem(
            UUID id, // user_id
            UUID profileId,
            String fullName,
            String initials,
            String email,
            String university,
            String level,
            int applicationsCount,
            boolean isActive,
            String suspensionReason,
            Instant createdAt
    ) {}

    public record LabsClaimsResponse(
            List<AdminLabItem> labs,
            List<AdminStudentItem> students
    ) {}

    // --- Offers DTOs ---
    public record AdminOfferItem(
            UUID id,
            String title,
            UUID labId,
            String labName,
            String city,
            String domain,
            String status,
            boolean isHidden,
            String hiddenReason,
            LocalDate closesAt,
            LocalDate startDate,
            int durationMonths,
            String compensationType,
            String compensationAmount,
            int applicationsCount,
            int skillsCount,
            boolean isExpired,
            boolean isIncomplete,
            List<String> missingFields,
            Instant createdAt
    ) {}

    public record AdminOfferDetail(
            UUID id,
            String title,
            UUID labId,
            String labName,
            String city,
            String domain,
            String description,
            List<String> tasks,
            List<String> skills,
            int durationMonths,
            LocalDate startDate,
            LocalDate closesAt,
            String compensationType,
            String compensationAmount,
            String status,
            boolean isHidden,
            String hiddenReason,
            Instant hiddenAt,
            int applicationsCount,
            boolean isExpired,
            boolean isIncomplete,
            List<String> missingFields,
            Instant createdAt
    ) {}

    public record LabOption(UUID id, String name) {}

    public record OffersResponse(
            List<AdminOfferItem> offers,
            List<AdminOfferItem> attentionOffers,
            List<LabOption> labOptions,
            List<String> cityOptions
    ) {}

    // =========================================================================
    // PAGE 1: OVERVIEW
    // =========================================================================
    public OverviewResponse getOverviewData() throws SQLException {
        Connection conn = pool.acquire();
        try {
            LocalDate today = LocalDate.now(ZONE_ID);

            int openOffers;
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT COUNT(*) FROM offers o
                    LEFT JOIN labs l ON o.lab_id = l.id
                    WHERE o.origin IN ('LAB_POSTED', 'INTERNAL')
                      AND o.status = 'PUBLISHED'
                      AND COALESCE(o.is_hidden, FALSE) = FALSE
                      AND (l.id IS NULL OR COALESCE(l.status, 'APPROVED') <> 'SUSPENDED')
                      AND (o.closes_at IS NULL OR o.closes_at >= ?)
                    """)) {
                ps.setDate(1, java.sql.Date.valueOf(today));
                try (ResultSet rs = ps.executeQuery()) {
                    openOffers = rs.next() ? rs.getInt(1) : 0;
                }
            }

            int totalStudents = queryInt(conn, "SELECT COUNT(*) FROM users WHERE role = 'STUDENT'");
            int newStudentsThisMonth = queryInt(conn, """
                    SELECT COUNT(*) FROM users
                    WHERE role = 'STUDENT'
                      AND created_at >= DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Casablanca') AT TIME ZONE 'Africa/Casablanca'
                    """);
            int totalLabs = queryInt(conn, "SELECT COUNT(*) FROM labs");
            int approvedLabs = queryInt(conn, "SELECT COUNT(*) FROM labs WHERE status = 'APPROVED'");
            int totalApplications = queryInt(conn, "SELECT COUNT(*) FROM applications");

            int expiredOffers = 0;
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT COUNT(*) FROM offers
                    WHERE origin IN ('LAB_POSTED', 'INTERNAL')
                      AND COALESCE(is_hidden, FALSE) = FALSE
                      AND closes_at IS NOT NULL
                      AND closes_at < ?
                    """)) {
                ps.setDate(1, java.sql.Date.valueOf(today));
                try (ResultSet rs = ps.executeQuery()) {
                    expiredOffers = rs.next() ? rs.getInt(1) : 0;
                }
            }

            int incompleteOffers = queryInt(conn, """
                    SELECT COUNT(*) FROM offers o
                    WHERE o.origin IN ('LAB_POSTED', 'INTERNAL')
                      AND COALESCE(o.is_hidden, FALSE) = FALSE
                      AND (
                          o.start_date IS NULL
                          OR o.closes_at IS NULL
                          OR COALESCE(TRIM(o.compensation_amount), TRIM(o.compensation_type), '') = ''
                          OR (SELECT COUNT(*) FROM offer_skills os WHERE os.offer_id = o.id) = 0
                      )
                    """);

            int attentionOffers = 0;
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT COUNT(*) FROM offers o
                    WHERE o.origin IN ('LAB_POSTED', 'INTERNAL')
                      AND COALESCE(o.is_hidden, FALSE) = FALSE
                      AND (
                          (o.closes_at IS NOT NULL AND o.closes_at < ?)
                          OR o.start_date IS NULL
                          OR o.closes_at IS NULL
                          OR COALESCE(TRIM(o.compensation_amount), TRIM(o.compensation_type), '') = ''
                          OR (SELECT COUNT(*) FROM offer_skills os WHERE os.offer_id = o.id) = 0
                      )
                    """)) {
                ps.setDate(1, java.sql.Date.valueOf(today));
                try (ResultSet rs = ps.executeQuery()) {
                    attentionOffers = rs.next() ? rs.getInt(1) : 0;
                }
            }

            // Applications per week (W1 oldest .. W8 current week) in Africa/Casablanca
            Map<Integer, Integer> buckets = new HashMap<>();
            LocalDate currentWeekStart = today.with(DayOfWeek.MONDAY);
            LocalDate firstWeekStart = currentWeekStart.minusWeeks(7);
            Instant eightWeeksAgo = firstWeekStart.atStartOfDay(ZONE_ID).toInstant();
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT created_at FROM applications WHERE created_at >= ?")) {
                ps.setTimestamp(1, Timestamp.from(eightWeeksAgo));
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        Timestamp ts = rs.getTimestamp("created_at");
                        if (ts == null) continue;
                        LocalDate d = ts.toInstant().atZone(ZONE_ID).toLocalDate();
                        long days = ChronoUnit.DAYS.between(firstWeekStart, d);
                        int bucket = (int) Math.floor(days / 7.0);
                        if (bucket >= 0 && bucket < 8) {
                            buckets.merge(bucket, 1, Integer::sum);
                        }
                    }
                }
            }
            List<WeeklyCount> weekly = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                weekly.add(new WeeklyCount("W" + (i + 1), buckets.getOrDefault(i, 0)));
            }

            // Real activity feed: registrations, published offers, applications
            List<ActivityItem> activity = new ArrayList<>();
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT COALESCE(sp.full_name, u.email) AS display_name, u.role, u.created_at
                    FROM users u
                    LEFT JOIN student_profiles sp ON sp.user_id = u.id
                    WHERE u.role IN ('STUDENT', 'LAB')
                    ORDER BY u.created_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp ts = rs.getTimestamp("created_at");
                    String role = "STUDENT".equals(rs.getString("role")) ? "student" : "lab account";
                    activity.add(new ActivityItem(
                            "New " + role + " registered: " + rs.getString("display_name"),
                            "REGISTRATION",
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT o.title, COALESCE(l.name, 'Laboratory') AS lab_name, o.created_at
                    FROM offers o
                    LEFT JOIN labs l ON o.lab_id = l.id
                    WHERE o.origin IN ('LAB_POSTED', 'INTERNAL')
                    ORDER BY o.created_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp ts = rs.getTimestamp("created_at");
                    activity.add(new ActivityItem(
                            rs.getString("lab_name") + " published \"" + rs.getString("title") + "\"",
                            "OFFER_PUBLISHED",
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }
            try (PreparedStatement ps = conn.prepareStatement("""
                    SELECT COALESCE(sp.full_name, 'Student') AS student_name, o.title AS offer_title, a.created_at
                    FROM applications a
                    JOIN student_profiles sp ON a.student_id = sp.id
                    JOIN offers o ON a.offer_id = o.id
                    ORDER BY a.created_at DESC
                    LIMIT 4
                    """);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp ts = rs.getTimestamp("created_at");
                    activity.add(new ActivityItem(
                            rs.getString("student_name") + " applied to \"" + rs.getString("offer_title") + "\"",
                            "APPLICATION",
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }
            activity.sort(Comparator.comparing(ActivityItem::timestamp).reversed());
            if (activity.size() > 6) {
                activity = activity.subList(0, 6);
            }

            return new OverviewResponse(
                    openOffers,
                    totalStudents,
                    newStudentsThisMonth,
                    totalLabs,
                    approvedLabs,
                    totalApplications,
                    attentionOffers,
                    expiredOffers,
                    incompleteOffers,
                    weekly,
                    activity
            );
        } finally {
            pool.release(conn);
        }
    }

    // =========================================================================
    // PAGE 2: LABS AND STUDENTS (auto-approved labs, Suspend/Reactivate)
    // =========================================================================
    public LabsClaimsResponse getLabsAndClaims(String search) throws SQLException {
        String q = search != null ? search.trim().toLowerCase(Locale.ROOT) : "";
        Connection conn = pool.acquire();
        try {
            // 1. All labs (searchable)
            List<AdminLabItem> labs = new ArrayList<>();
            String labsSql = """
                    SELECT l.id, l.name, l.city, l.domain, l.status, l.rejection_reason, l.suspension_reason, l.created_at,
                           (SELECT u.email FROM lab_members lm JOIN users u ON lm.user_id = u.id WHERE lm.lab_id = l.id ORDER BY lm.created_at ASC LIMIT 1) AS contact_email,
                           (SELECT COUNT(*) FROM offers o WHERE o.lab_id = l.id) AS offers_count,
                           (SELECT COUNT(*) FROM lab_members lm WHERE lm.lab_id = l.id) AS members_count
                    FROM labs l
                    ORDER BY CASE l.status WHEN 'SUSPENDED' THEN 1 WHEN 'APPROVED' THEN 2 ELSE 3 END, l.name ASC
                    """;
            try (PreparedStatement ps = conn.prepareStatement(labsSql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String name = rs.getString("name");
                    String city = rs.getString("city");
                    String email = rs.getString("contact_email");
                    if (!q.isEmpty()
                            && !contains(name, q)
                            && !contains(city, q)
                            && !contains(email, q)) {
                        continue;
                    }
                    Timestamp ts = rs.getTimestamp("created_at");
                    labs.add(new AdminLabItem(
                            (UUID) rs.getObject("id"),
                            name,
                            city,
                            initials(name),
                            rs.getString("domain"),
                            email != null ? email : "—",
                            rs.getInt("offers_count"),
                            rs.getInt("members_count"),
                            rs.getString("status"),
                            rs.getString("rejection_reason"),
                            rs.getString("suspension_reason"),
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }

            // 3. Students (searchable)
            List<AdminStudentItem> students = new ArrayList<>();
            String studentsSql = """
                    SELECT u.id AS user_id, sp.id AS profile_id,
                           COALESCE(sp.full_name, u.email) AS full_name,
                           u.email, sp.university, sp.level, u.is_active,
                           u.suspension_reason, u.created_at,
                           (SELECT COUNT(*) FROM applications a WHERE a.student_id = sp.id) AS apps_count
                    FROM users u
                    LEFT JOIN student_profiles sp ON sp.user_id = u.id
                    WHERE u.role = 'STUDENT'
                    ORDER BY u.is_active ASC, u.created_at DESC
                    """;
            try (PreparedStatement ps = conn.prepareStatement(studentsSql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String fullName = rs.getString("full_name");
                    String email = rs.getString("email");
                    String univ = rs.getString("university");
                    if (!q.isEmpty()
                            && !contains(fullName, q)
                            && !contains(email, q)
                            && !contains(univ, q)) {
                        continue;
                    }
                    Timestamp ts = rs.getTimestamp("created_at");
                    students.add(new AdminStudentItem(
                            (UUID) rs.getObject("user_id"),
                            (UUID) rs.getObject("profile_id"),
                            fullName,
                            initials(fullName),
                            email,
                            univ != null ? univ : "—",
                            rs.getString("level") != null ? rs.getString("level") : "—",
                            rs.getInt("apps_count"),
                            rs.getBoolean("is_active"),
                            rs.getString("suspension_reason"),
                            ts != null ? ts.toInstant() : Instant.now()
                    ));
                }
            }

            return new LabsClaimsResponse(labs, students);
        } finally {
            pool.release(conn);
        }
    }

    public boolean suspendLab(UUID labId, String reason, UUID actorUserId) throws SQLException {
        String cleanReason = reason != null ? reason.trim() : "";
        Connection conn = pool.acquire();
        try {
            boolean originalAuto = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                int updated;
                try (PreparedStatement ps = conn.prepareStatement("""
                        UPDATE labs
                        SET status = 'SUSPENDED', verified = FALSE, suspension_reason = ?,
                            suspended_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ?
                        """)) {
                    ps.setString(1, cleanReason);
                    ps.setObject(2, labId);
                    updated = ps.executeUpdate();
                }
                if (updated == 0) {
                    conn.rollback();
                    return false;
                }
                // Deactivate lab member accounts and kill all their active sessions
                try (PreparedStatement ps = conn.prepareStatement("""
                        UPDATE users
                        SET is_active = FALSE, suspension_reason = ?, suspended_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE id IN (SELECT user_id FROM lab_members WHERE lab_id = ?)
                          AND role <> 'ADMIN'
                        """)) {
                    ps.setString(1, cleanReason);
                    ps.setObject(2, labId);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = conn.prepareStatement("""
                        DELETE FROM sessions
                        WHERE user_id IN (SELECT user_id FROM lab_members WHERE lab_id = ?)
                        """)) {
                    ps.setObject(1, labId);
                    ps.executeUpdate();
                }
                insertAuditLog(conn, actorUserId, "LAB_SUSPENDED", "LAB", labId.toString(), cleanReason);
                conn.commit();
                return true;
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

    public boolean reactivateLab(UUID labId, UUID actorUserId) throws SQLException {
        Connection conn = pool.acquire();
        try {
            boolean originalAuto = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                int updated;
                try (PreparedStatement ps = conn.prepareStatement("""
                        UPDATE labs
                        SET status = 'APPROVED', verified = TRUE, suspension_reason = NULL,
                            suspended_at = NULL, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ?
                        """)) {
                    ps.setObject(1, labId);
                    updated = ps.executeUpdate();
                }
                if (updated == 0) {
                    conn.rollback();
                    return false;
                }
                try (PreparedStatement ps = conn.prepareStatement("""
                        UPDATE users
                        SET is_active = TRUE, suspension_reason = NULL, suspended_at = NULL, updated_at = CURRENT_TIMESTAMP
                        WHERE id IN (SELECT user_id FROM lab_members WHERE lab_id = ?)
                        """)) {
                    ps.setObject(1, labId);
                    ps.executeUpdate();
                }
                insertAuditLog(conn, actorUserId, "LAB_REACTIVATED", "LAB", labId.toString(), null);
                conn.commit();
                return true;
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

    public boolean suspendStudent(UUID userId, String reason, UUID actorUserId) throws SQLException {
        String cleanReason = reason != null ? reason.trim() : "";
        Connection conn = pool.acquire();
        try {
            boolean originalAuto = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                int updated;
                try (PreparedStatement ps = conn.prepareStatement("""
                        UPDATE users
                        SET is_active = FALSE, suspension_reason = ?, suspended_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ? AND role = 'STUDENT'
                        """)) {
                    ps.setString(1, cleanReason);
                    ps.setObject(2, userId);
                    updated = ps.executeUpdate();
                }
                if (updated == 0) {
                    conn.rollback();
                    return false;
                }
                try (PreparedStatement ps = conn.prepareStatement("DELETE FROM sessions WHERE user_id = ?")) {
                    ps.setObject(1, userId);
                    ps.executeUpdate();
                }
                insertAuditLog(conn, actorUserId, "STUDENT_SUSPENDED", "USER", userId.toString(), cleanReason);
                conn.commit();
                return true;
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

    public boolean reactivateStudent(UUID userId, UUID actorUserId) throws SQLException {
        Connection conn = pool.acquire();
        try {
            int updated;
            try (PreparedStatement ps = conn.prepareStatement("""
                    UPDATE users
                    SET is_active = TRUE, suspension_reason = NULL, suspended_at = NULL, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND role = 'STUDENT'
                    """)) {
                ps.setObject(1, userId);
                updated = ps.executeUpdate();
            }
            if (updated > 0) {
                insertAuditLog(conn, actorUserId, "STUDENT_REACTIVATED", "USER", userId.toString(), null);
                return true;
            }
            return false;
        } finally {
            pool.release(conn);
        }
    }

    // =========================================================================
    // PAGE 3: OFFERS (List, Filter, Detail, Hide, Restore)
    // =========================================================================
    public OffersResponse getOffers(String search, UUID labIdFilter, String cityFilter, String statusFilter) throws SQLException {
        String q = search != null ? search.trim().toLowerCase(Locale.ROOT) : "";
        String city = cityFilter != null ? cityFilter.trim().toLowerCase(Locale.ROOT) : "";
        String status = statusFilter != null ? statusFilter.trim().toUpperCase(Locale.ROOT) : "";
        LocalDate today = LocalDate.now(ZONE_ID);

        Connection conn = pool.acquire();
        try {
            String sql = """
                    SELECT o.id, o.title, o.lab_id, COALESCE(l.name, 'Laboratory') AS lab_name,
                           COALESCE(o.location, l.city, '') AS city,
                           o.domain, o.status, COALESCE(o.is_hidden, FALSE) AS is_hidden,
                           o.hidden_reason, o.closes_at, o.start_date, o.duration_months,
                           o.compensation_type, o.compensation_amount, o.created_at,
                           (SELECT COUNT(*) FROM applications a WHERE a.offer_id = o.id) AS apps_count,
                           (SELECT COUNT(*) FROM offer_skills os WHERE os.offer_id = o.id) AS skills_count
                    FROM offers o
                    LEFT JOIN labs l ON o.lab_id = l.id
                    WHERE o.origin IN ('LAB_POSTED', 'INTERNAL')
                    ORDER BY o.created_at DESC
                    """;

            List<AdminOfferItem> all = new ArrayList<>();
            Set<String> citiesSet = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            Map<UUID, String> labsMap = new LinkedHashMap<>();

            try (PreparedStatement ps = conn.prepareStatement(sql);
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    UUID offerId = (UUID) rs.getObject("id");
                    UUID offerLabId = (UUID) rs.getObject("lab_id");
                    String labName = rs.getString("lab_name");
                    String offerCity = rs.getString("city");
                    String offerStatus = rs.getString("status");
                    boolean isHidden = rs.getBoolean("is_hidden");
                    java.sql.Date clSql = rs.getDate("closes_at");
                    LocalDate closesAt = clSql != null ? clSql.toLocalDate() : null;
                    java.sql.Date stSql = rs.getDate("start_date");
                    LocalDate startDate = stSql != null ? stSql.toLocalDate() : null;
                    String compType = rs.getString("compensation_type");
                    String compAmount = rs.getString("compensation_amount");
                    int skillsCount = rs.getInt("skills_count");
                    Timestamp crTs = rs.getTimestamp("created_at");

                    if (offerLabId != null) labsMap.put(offerLabId, labName);
                    if (offerCity != null && !offerCity.isBlank()) citiesSet.add(offerCity);

                    boolean isExpired = closesAt != null && closesAt.isBefore(today);
                    List<String> missing = new ArrayList<>();
                    if (startDate == null) missing.add("start date");
                    if (closesAt == null) missing.add("deadline");
                    if ((compAmount == null || compAmount.isBlank()) && (compType == null || compType.isBlank())) {
                        missing.add("compensation");
                    }
                    if (skillsCount == 0) missing.add("skills");
                    boolean isIncomplete = !missing.isEmpty();

                    all.add(new AdminOfferItem(
                            offerId,
                            rs.getString("title"),
                            offerLabId,
                            labName,
                            offerCity,
                            rs.getString("domain"),
                            offerStatus,
                            isHidden,
                            rs.getString("hidden_reason"),
                            closesAt,
                            startDate,
                            rs.getInt("duration_months"),
                            compType,
                            compAmount,
                            rs.getInt("apps_count"),
                            skillsCount,
                            isExpired,
                            isIncomplete,
                            missing,
                            crTs != null ? crTs.toInstant() : Instant.now()
                    ));
                }
            }

            List<AdminOfferItem> attention = all.stream()
                    .filter(o -> !o.isHidden() && (o.isExpired() || o.isIncomplete()))
                    .toList();

            List<AdminOfferItem> filtered = all.stream()
                    .filter(o -> {
                        if (!q.isEmpty()
                                && !contains(o.title(), q)
                                && !contains(o.labName(), q)
                                && !contains(o.city(), q)
                                && !contains(o.domain(), q)) {
                            return false;
                        }
                        if (labIdFilter != null && !labIdFilter.equals(o.labId())) {
                            return false;
                        }
                        if (!city.isEmpty() && !"ALL".equalsIgnoreCase(city) && !contains(o.city(), city)) {
                            return false;
                        }
                        if (!status.isEmpty() && !"ALL".equals(status)) {
                            return switch (status) {
                                case "HIDDEN" -> o.isHidden();
                                case "EXPIRED" -> !o.isHidden() && o.isExpired();
                                case "INCOMPLETE" -> !o.isHidden() && o.isIncomplete();
                                default -> !o.isHidden() && status.equalsIgnoreCase(o.status());
                            };
                        }
                        return true;
                    })
                    .toList();

            List<LabOption> labOptions = labsMap.entrySet().stream()
                    .map(e -> new LabOption(e.getKey(), e.getValue()))
                    .sorted(Comparator.comparing(LabOption::name, String.CASE_INSENSITIVE_ORDER))
                    .toList();

            return new OffersResponse(filtered, attention, labOptions, new ArrayList<>(citiesSet));
        } finally {
            pool.release(conn);
        }
    }

    public Optional<AdminOfferDetail> getOfferDetail(UUID offerId) throws SQLException {
        if (offerId == null) return Optional.empty();
        LocalDate today = LocalDate.now(ZONE_ID);
        Connection conn = pool.acquire();
        try {
            String sql = """
                    SELECT o.id, o.title, o.lab_id, COALESCE(l.name, 'Laboratory') AS lab_name,
                           COALESCE(o.location, l.city, '') AS city, o.domain, o.description,
                           o.tasks, o.duration_months, o.start_date, o.closes_at,
                           o.compensation_type, o.compensation_amount, o.status,
                           COALESCE(o.is_hidden, FALSE) AS is_hidden, o.hidden_reason, o.hidden_at, o.created_at,
                           (SELECT COUNT(*) FROM applications a WHERE a.offer_id = o.id) AS apps_count,
                           ARRAY(SELECT s.name FROM offer_skills os JOIN skills s ON os.skill_id = s.id WHERE os.offer_id = o.id ORDER BY s.name) AS skill_names
                    FROM offers o
                    LEFT JOIN labs l ON o.lab_id = l.id
                    WHERE o.id = ?
                    """;
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setObject(1, offerId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) return Optional.empty();
                    java.sql.Date stSql = rs.getDate("start_date");
                    LocalDate startDate = stSql != null ? stSql.toLocalDate() : null;
                    java.sql.Date clSql = rs.getDate("closes_at");
                    LocalDate closesAt = clSql != null ? clSql.toLocalDate() : null;
                    Timestamp hTs = rs.getTimestamp("hidden_at");
                    Timestamp cTs = rs.getTimestamp("created_at");

                    Array tArr = rs.getArray("tasks");
                    List<String> tasks = tArr != null ? Arrays.asList((String[]) tArr.getArray()) : List.of();
                    Array sArr = rs.getArray("skill_names");
                    List<String> skills = sArr != null ? Arrays.asList((String[]) sArr.getArray()) : List.of();

                    String compType = rs.getString("compensation_type");
                    String compAmount = rs.getString("compensation_amount");
                    boolean isExpired = closesAt != null && closesAt.isBefore(today);
                    List<String> missing = new ArrayList<>();
                    if (startDate == null) missing.add("start date");
                    if (closesAt == null) missing.add("deadline");
                    if ((compAmount == null || compAmount.isBlank()) && (compType == null || compType.isBlank())) {
                        missing.add("compensation");
                    }
                    if (skills.isEmpty()) missing.add("skills");

                    return Optional.of(new AdminOfferDetail(
                            offerId,
                            rs.getString("title"),
                            (UUID) rs.getObject("lab_id"),
                            rs.getString("lab_name"),
                            rs.getString("city"),
                            rs.getString("domain"),
                            rs.getString("description"),
                            tasks,
                            skills,
                            rs.getInt("duration_months"),
                            startDate,
                            closesAt,
                            compType,
                            compAmount,
                            rs.getString("status"),
                            rs.getBoolean("is_hidden"),
                            rs.getString("hidden_reason"),
                            hTs != null ? hTs.toInstant() : null,
                            rs.getInt("apps_count"),
                            isExpired,
                            !missing.isEmpty(),
                            missing,
                            cTs != null ? cTs.toInstant() : Instant.now()
                    ));
                }
            }
        } finally {
            pool.release(conn);
        }
    }

    public boolean hideOffer(UUID offerId, String reason, UUID actorUserId) throws SQLException {
        String cleanReason = reason != null ? reason.trim() : "";
        Connection conn = pool.acquire();
        try {
            int updated;
            try (PreparedStatement ps = conn.prepareStatement("""
                    UPDATE offers
                    SET is_hidden = TRUE, hidden_reason = ?, hidden_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """)) {
                ps.setString(1, cleanReason);
                ps.setObject(2, offerId);
                updated = ps.executeUpdate();
            }
            if (updated > 0) {
                insertAuditLog(conn, actorUserId, "OFFER_HIDDEN", "OFFER", offerId.toString(), cleanReason);
                return true;
            }
            return false;
        } finally {
            pool.release(conn);
        }
    }

    public boolean restoreOffer(UUID offerId, UUID actorUserId) throws SQLException {
        Connection conn = pool.acquire();
        try {
            int updated;
            try (PreparedStatement ps = conn.prepareStatement("""
                    UPDATE offers
                    SET is_hidden = FALSE, hidden_reason = NULL, hidden_at = NULL, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """)) {
                ps.setObject(1, offerId);
                updated = ps.executeUpdate();
            }
            if (updated > 0) {
                insertAuditLog(conn, actorUserId, "OFFER_RESTORED", "OFFER", offerId.toString(), null);
                return true;
            }
            return false;
        } finally {
            pool.release(conn);
        }
    }

    // =========================================================================
    // HELPERS
    // =========================================================================
    private int queryInt(Connection conn, String sql) throws SQLException {
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            return rs.next() ? rs.getInt(1) : 0;
        }
    }

    private void insertAuditLog(Connection conn, UUID userId, String action, String resourceType, String resourceId, String reason) {
        String sql = """
                INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, details_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?::jsonb, CURRENT_TIMESTAMP)
                """;
        String json = (reason != null && !reason.isBlank())
                ? "{\"reason\":\"" + escapeJson(reason) + "\"}"
                : "{}";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, UUID.randomUUID());
            if (userId != null) ps.setObject(2, userId);
            else ps.setNull(2, Types.OTHER);
            ps.setString(3, action);
            ps.setString(4, resourceType);
            ps.setString(5, resourceId);
            ps.setString(6, json);
            ps.executeUpdate();
        } catch (SQLException ignored) {}
    }

    private static String escapeJson(String s) {
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
    }

    private static boolean contains(String haystack, String needleLower) {
        return haystack != null && haystack.toLowerCase(Locale.ROOT).contains(needleLower);
    }

    private static String initials(String name) {
        if (name == null || name.isBlank()) return "U";
        String[] parts = name.trim().split("\\s+");
        if (parts.length >= 2) {
            return (parts[0].substring(0, 1) + parts[1].substring(0, 1)).toUpperCase(Locale.ROOT);
        }
        return name.substring(0, Math.min(2, name.length())).toUpperCase(Locale.ROOT);
    }
}
