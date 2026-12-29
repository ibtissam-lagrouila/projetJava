package com.fitwell.service;

import com.fitwell.dao.MessageDao;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class MessageService {

    private final MessageDao messageDao;

    public MessageService(MessageDao messageDao) {
        this.messageDao = messageDao;
    }

    public List<Map<String, Object>> getConversations(UUID userId)
            throws SQLException {

        return messageDao.findThreadsByUser(userId);
    }

    public List<Map<String, Object>> getMessages(
            UUID threadId,
            UUID userId) throws SQLException {
        if (!messageDao.isParticipant(threadId, userId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }

        messageDao.markMessagesAsRead(threadId, userId);

        return messageDao.findMessagesByThread(threadId);
    }

    public UUID sendMessage(
            UUID threadId,
            UUID senderId,
            String content) throws SQLException {

        if (!messageDao.isParticipant(threadId, senderId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }

        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Message cannot be empty.");
        }

        return messageDao.sendMessage(threadId, senderId, content);
    }

    public boolean deleteMessage(
            UUID threadId,
            UUID messageId,
            UUID userId) throws SQLException {

        if (!messageDao.isParticipant(threadId, userId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }

        boolean deleted = messageDao.deleteMessage(
                messageId,
                threadId,
                userId);

        if (!deleted) {
            throw new IllegalArgumentException("Message not found or not yours.");
        }

        return true;
    }

    public List<Map<String, Object>> getLabConversations(UUID labId, UUID userId) throws SQLException {
        return messageDao.findThreadsByLab(labId, userId);
    }

    public List<Map<String, Object>> getLabMessages(UUID threadId, UUID labId, UUID userId) throws SQLException {
        if (!messageDao.isThreadOwnedByLab(threadId, labId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }
        messageDao.ensureParticipant(threadId, userId);
        messageDao.markMessagesAsRead(threadId, userId);
        return messageDao.findMessagesByThread(threadId);
    }

    public UUID sendLabMessage(UUID threadId, UUID labId, UUID senderId, String content) throws SQLException {
        if (!messageDao.isThreadOwnedByLab(threadId, labId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Message cannot be empty.");
        }
        messageDao.ensureParticipant(threadId, senderId);
        return messageDao.sendMessage(threadId, senderId, content);
    }

    public boolean deleteLabMessage(UUID threadId, UUID labId, UUID messageId, UUID userId) throws SQLException {
        if (!messageDao.isThreadOwnedByLab(threadId, labId)) {
            throw new IllegalArgumentException("Conversation not found.");
        }
        boolean deleted = messageDao.deleteMessage(messageId, threadId, userId);
        if (!deleted) {
            throw new IllegalArgumentException("Message not found or not yours.");
        }
        return true;
    }
}