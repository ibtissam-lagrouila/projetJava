package com.fitwell.dao;

import com.fitwell.core.db.ConnectionPool;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;

public final class MessageDao {

    private final ConnectionPool pool;

    public MessageDao(ConnectionPool pool) {
        this.pool = pool;
    }

    public boolean deleteMessage(UUID messageId, UUID threadId, UUID senderId)
            throws SQLException {

        String sql = """
                DELETE FROM messages
                WHERE id = ?
                  AND thread_id = ?
                  AND sender_id = ?
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement stmt = conn.prepareStatement(sql)) {
            stmt.setObject(1, messageId);
            stmt.setObject(2, threadId);
            stmt.setObject(3, senderId);

            return stmt.executeUpdate() > 0;
        } finally {
            pool.release(conn);
        }
    }

    public UUID createOrGetThread(
            UUID applicationId,
            UUID studentUserId,
            java.util.List<UUID> labUserIds) throws SQLException {

        if (applicationId == null || studentUserId == null) {
            throw new IllegalArgumentException("Application and student are required.");
        }

        Connection conn = pool.acquire();

        try {
            conn.setAutoCommit(false);

            UUID threadId = null;

            String findSql = """
                        SELECT id
                        FROM threads
                        WHERE application_id = ?
                        LIMIT 1
                    """;

            try (PreparedStatement ps = conn.prepareStatement(findSql)) {
                ps.setObject(1, applicationId);

                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        threadId = (UUID) rs.getObject("id");
                    }
                }
            }

            if (threadId == null) {
                String insertSql = """
                            INSERT INTO threads (application_id)
                            VALUES (?)
                            RETURNING id
                        """;

                try (PreparedStatement ps = conn.prepareStatement(insertSql)) {
                    ps.setObject(1, applicationId);

                    try (ResultSet rs = ps.executeQuery()) {
                        if (rs.next()) {
                            threadId = (UUID) rs.getObject("id");
                        }
                    }
                }
            }

            String participantSql = """
                        INSERT INTO thread_participants (thread_id, user_id)
                        VALUES (?, ?)
                        ON CONFLICT (thread_id, user_id) DO NOTHING
                    """;

            try (PreparedStatement ps = conn.prepareStatement(participantSql)) {
                ps.setObject(1, threadId);
                ps.setObject(2, studentUserId);
                ps.executeUpdate();

                if (labUserIds != null) {
                    for (UUID userId : labUserIds) {
                        if (userId == null)
                            continue;

                        ps.setObject(1, threadId);
                        ps.setObject(2, userId);
                        ps.executeUpdate();
                    }
                }
            }

            conn.commit();
            return threadId;

        } catch (SQLException | RuntimeException e) {
            conn.rollback();
            throw e;
        } finally {
            pool.release(conn);
        }
    }

    public java.util.List<java.util.Map<String, Object>> findThreadsByUser(
            UUID userId) throws SQLException {

        java.util.List<java.util.Map<String, Object>> threads = new java.util.ArrayList<>();

        String sql = """

                SELECT
                    t.id AS thread_id,
                    t.application_id,
                    t.created_at,
                    COALESCE(l.name, o.employer, 'Research Partner') AS lab_name,
                    o.title AS offer_title,
                    m.content AS last_message,
                    m.created_at AS last_message_at,
                    m.sender_id AS last_sender_id,
                    (SELECT COUNT(*) FROM messages um
                     WHERE um.thread_id = t.id
                       AND um.sender_id <> ?
                       AND um.read_at IS NULL) AS unread_count
                FROM thread_participants tp
                JOIN threads t ON t.id = tp.thread_id
                LEFT JOIN applications a ON a.id = t.application_id
                LEFT JOIN offers o ON o.id = a.offer_id
                LEFT JOIN labs l ON l.id = o.lab_id
                LEFT JOIN LATERAL (
                    SELECT content, created_at, sender_id
                    FROM messages
                    WHERE thread_id = t.id
                    ORDER BY created_at DESC
                    LIMIT 1
                ) m ON TRUE
                WHERE tp.user_id = ?
                ORDER BY COALESCE(m.created_at, t.created_at) DESC

                    """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, userId);
            ps.setObject(2, userId);

            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    java.util.Map<String, Object> thread = new java.util.HashMap<>();

                    thread.put("id", rs.getObject("thread_id"));
                    thread.put("applicationId", rs.getObject("application_id"));
                    thread.put("labName", rs.getString("lab_name"));
                    thread.put("offerTitle", rs.getString("offer_title"));
                    thread.put("createdAt", rs.getTimestamp("created_at"));
                    thread.put("lastMessage", rs.getString("last_message"));
                    thread.put("lastMessageAt", rs.getTimestamp("last_message_at"));
                    thread.put("lastSenderId", rs.getObject("last_sender_id"));
                    thread.put("unreadCount", rs.getInt("unread_count"));

                    threads.add(thread);
                }
            }
        } finally {
            pool.release(conn);
        }

        return threads;
    }

    public java.util.List<java.util.Map<String, Object>> findThreadsByLab(
            UUID labId,
            UUID labUserId) throws SQLException {

        java.util.List<java.util.Map<String, Object>> threads = new java.util.ArrayList<>();

        String sql = """
                SELECT
                    t.id AS thread_id,
                    t.application_id,
                    t.created_at,
                    o.id AS offer_id,
                    o.title AS offer_title,
                    COALESCE(l.name, 'Laboratory') AS lab_name,
                    COALESCE(sp.full_name, su.email, 'Candidate') AS student_name,
                    sp.level AS student_level,
                    sp.university AS student_university,
                    m.content AS last_message,
                    m.created_at AS last_message_at,
                    m.sender_id AS last_sender_id,
                    (SELECT COUNT(*) FROM messages um
                     WHERE um.thread_id = t.id
                       AND um.sender_id <> ?
                       AND um.read_at IS NULL) AS unread_count
                FROM threads t
                JOIN applications a ON a.id = t.application_id
                JOIN offers o ON o.id = a.offer_id
                LEFT JOIN labs l ON l.id = o.lab_id
                LEFT JOIN student_profiles sp ON sp.id = a.student_id
                LEFT JOIN users su ON su.id = sp.user_id
                LEFT JOIN LATERAL (
                    SELECT content, created_at, sender_id
                    FROM messages
                    WHERE thread_id = t.id
                    ORDER BY created_at DESC
                    LIMIT 1
                ) m ON TRUE
                WHERE o.lab_id = ?
                ORDER BY COALESCE(m.created_at, t.created_at) DESC
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, labUserId);
            ps.setObject(2, labId);

            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    java.util.Map<String, Object> thread = new java.util.HashMap<>();

                    thread.put("id", rs.getObject("thread_id"));
                    thread.put("applicationId", rs.getObject("application_id"));
                    thread.put("offerId", rs.getObject("offer_id"));
                    thread.put("offerTitle", rs.getString("offer_title"));
                    thread.put("labName", rs.getString("lab_name"));
                    thread.put("studentName", rs.getString("student_name"));
                    thread.put("studentLevel", rs.getString("student_level"));
                    thread.put("studentUniversity", rs.getString("student_university"));
                    thread.put("createdAt", rs.getTimestamp("created_at"));
                    thread.put("lastMessage", rs.getString("last_message"));
                    thread.put("lastMessageAt", rs.getTimestamp("last_message_at"));
                    thread.put("lastSenderId", rs.getObject("last_sender_id"));
                    thread.put("unreadCount", rs.getInt("unread_count"));

                    threads.add(thread);
                }
            }
        } finally {
            pool.release(conn);
        }

        return threads;
    }

    public boolean isThreadOwnedByLab(UUID threadId, UUID labId) throws SQLException {
        if (threadId == null || labId == null) {
            return false;
        }
        String sql = """
                SELECT EXISTS (
                    SELECT 1
                    FROM threads t
                    JOIN applications a ON a.id = t.application_id
                    JOIN offers o ON o.id = a.offer_id
                    WHERE t.id = ?
                      AND o.lab_id = ?
                )
                """;
        Connection conn = pool.acquire();
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);
            ps.setObject(2, labId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getBoolean(1);
            }
        } finally {
            pool.release(conn);
        }
    }

    public void ensureParticipant(UUID threadId, UUID userId) throws SQLException {
        if (threadId == null || userId == null) {
            return;
        }
        String sql = """
                INSERT INTO thread_participants (thread_id, user_id)
                VALUES (?, ?)
                ON CONFLICT (thread_id, user_id) DO NOTHING
                """;
        Connection conn = pool.acquire();
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);
            ps.setObject(2, userId);
            ps.executeUpdate();
        } finally {
            pool.release(conn);
        }
    }

    public java.util.List<java.util.Map<String, Object>> findMessagesByThread(
            UUID threadId) throws SQLException {

        java.util.List<java.util.Map<String, Object>> messages = new java.util.ArrayList<>();

        String sql = """
                    SELECT id, thread_id, sender_id, content, read_at, created_at
                    FROM messages
                    WHERE thread_id = ?
                    ORDER BY created_at ASC
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);

            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    java.util.Map<String, Object> message = new java.util.HashMap<>();

                    message.put("id", rs.getObject("id"));
                    message.put("threadId", rs.getObject("thread_id"));
                    message.put("senderId", rs.getObject("sender_id"));
                    message.put("content", rs.getString("content"));
                    message.put("readAt", rs.getTimestamp("read_at"));
                    message.put("createdAt", rs.getTimestamp("created_at"));

                    messages.add(message);
                }
            }
        } finally {
            pool.release(conn);
        }

        return messages;
    }

    public UUID sendMessage(
            UUID threadId,
            UUID senderId,
            String content) throws SQLException {

        if (threadId == null || senderId == null
                || content == null || content.isBlank()) {
            throw new IllegalArgumentException("Invalid message data.");
        }

        String sql = """
                    INSERT INTO messages (thread_id, sender_id, content)
                    VALUES (?, ?, ?)
                    RETURNING id
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);
            ps.setObject(2, senderId);
            ps.setString(3, content.trim());

            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return (UUID) rs.getObject("id");
                }
            }
        } finally {
            pool.release(conn);
        }

        throw new SQLException("Message could not be created.");
    }

    public void markMessagesAsRead(
            UUID threadId,
            UUID userId) throws SQLException {

        String sql = """
                    UPDATE messages
                    SET read_at = CURRENT_TIMESTAMP
                    WHERE thread_id = ?
                      AND sender_id <> ?
                      AND read_at IS NULL
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);
            ps.setObject(2, userId);
            ps.executeUpdate();
        } finally {
            pool.release(conn);
        }
    }

    public boolean isParticipant(
            UUID threadId,
            UUID userId) throws SQLException {

        String sql = """
                    SELECT EXISTS (
                        SELECT 1
                        FROM thread_participants
                        WHERE thread_id = ?
                          AND user_id = ?
                    )
                """;

        Connection conn = pool.acquire();

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, threadId);
            ps.setObject(2, userId);

            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getBoolean(1);
            }
        } finally {
            pool.release(conn);
        }
    }

    public record ThreadMessageRow(UUID id, UUID senderId, String senderRole, String content, java.time.Instant createdAt) {
        public ThreadMessageRow(UUID id, UUID senderId, String senderRole, String content) {
            this(id, senderId, senderRole, content, null);
        }
    }

    public record ThreadAssistantContext(
            UUID threadId,
            String offerTitle,
            boolean studentAiEnabled,
            java.util.List<String> namesToStrip,
            java.util.List<ThreadMessageRow> lastMessages
    ) {}

    public ThreadAssistantContext getThreadAssistantContext(UUID threadId, int maxMessages) throws SQLException {
        if (threadId == null) {
            return null;
        }
        Connection conn = pool.acquire();
        try {
            String metaSql = """
                    SELECT
                        t.id,
                        o.title AS offer_title,
                        COALESCE(sp.ai_assistance_enabled, TRUE) AS ai_enabled,
                        sp.full_name AS student_name,
                        l.name AS lab_name
                    FROM threads t
                    LEFT JOIN applications a ON a.id = t.application_id
                    LEFT JOIN offers o ON o.id = a.offer_id
                    LEFT JOIN labs l ON l.id = o.lab_id
                    LEFT JOIN student_profiles sp ON sp.id = a.student_id
                    WHERE t.id = ?
                    """;

            String offerTitle = null;
            boolean aiEnabled = true;
            java.util.List<String> namesToStrip = new java.util.ArrayList<>();

            try (PreparedStatement ps = conn.prepareStatement(metaSql)) {
                ps.setObject(1, threadId);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        return null;
                    }
                    offerTitle = rs.getString("offer_title");
                    aiEnabled = rs.getBoolean("ai_enabled");
                    String studentName = rs.getString("student_name");
                    String labName = rs.getString("lab_name");
                    if (studentName != null && !studentName.isBlank()) namesToStrip.add(studentName);
                    if (labName != null && !labName.isBlank()) namesToStrip.add(labName);
                }
            }

            // Collect participant email local-parts to avoid leaking identifiers used as names
            String namesSql = """
                    SELECT u.email, sp.full_name
                    FROM thread_participants tp
                    JOIN users u ON u.id = tp.user_id
                    LEFT JOIN student_profiles sp ON sp.user_id = u.id
                    WHERE tp.thread_id = ?
                    """;
            try (PreparedStatement ps = conn.prepareStatement(namesSql)) {
                ps.setObject(1, threadId);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        String fullName = rs.getString("full_name");
                        if (fullName != null && !fullName.isBlank()) namesToStrip.add(fullName);
                        String email = rs.getString("email");
                        if (email != null && email.contains("@")) {
                            String local = email.substring(0, email.indexOf('@'));
                            if (local.length() >= 3) namesToStrip.add(local);
                        }
                    }
                }
            }

            java.util.List<ThreadMessageRow> msgs = new java.util.ArrayList<>();
            String msgSql = """
                    SELECT id, sender_id, sender_role, content, created_at FROM (
                        SELECT m.id, m.sender_id, u.role AS sender_role, m.content, m.created_at
                        FROM messages m
                        LEFT JOIN users u ON u.id = m.sender_id
                        WHERE m.thread_id = ?
                        ORDER BY m.created_at DESC
                        LIMIT ?
                    ) recent
                    ORDER BY created_at ASC
                    """;
            try (PreparedStatement ps = conn.prepareStatement(msgSql)) {
                ps.setObject(1, threadId);
                ps.setInt(2, Math.max(1, maxMessages));
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        java.sql.Timestamp ts = rs.getTimestamp("created_at");
                        msgs.add(new ThreadMessageRow(
                                (UUID) rs.getObject("id"),
                                (UUID) rs.getObject("sender_id"),
                                rs.getString("sender_role"),
                                rs.getString("content"),
                                ts != null ? ts.toInstant() : null
                        ));
                    }
                }
            }

            return new ThreadAssistantContext(threadId, offerTitle, aiEnabled, namesToStrip, msgs);
        } finally {
            pool.release(conn);
        }
    }
}