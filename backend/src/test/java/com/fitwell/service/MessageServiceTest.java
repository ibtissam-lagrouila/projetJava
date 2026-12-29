package com.fitwell.service;

import com.fitwell.dao.MessageDao;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MessageServiceTest {

    @Test
    @DisplayName("Lab cannot read, reply to, or delete messages in another lab's thread (404 semantics)")
    void labIsolatedFromOtherLabsThreads() throws Exception {
        MessageDao dao = mock(MessageDao.class);
        MessageService service = new MessageService(dao);

        UUID threadId = UUID.randomUUID();
        UUID otherLabId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID messageId = UUID.randomUUID();

        when(dao.isThreadOwnedByLab(threadId, otherLabId)).thenReturn(false);

        assertThrows(IllegalArgumentException.class,
                () -> service.getLabMessages(threadId, otherLabId, userId));
        assertThrows(IllegalArgumentException.class,
                () -> service.sendLabMessage(threadId, otherLabId, userId, "Hello"));
        assertThrows(IllegalArgumentException.class,
                () -> service.deleteLabMessage(threadId, otherLabId, messageId, userId));

        verify(dao, never()).markMessagesAsRead(any(), any());
        verify(dao, never()).sendMessage(any(), any(), any());
        verify(dao, never()).deleteMessage(any(), any(), any());
    }

    @Test
    @DisplayName("Lab reading own thread ensures participant and marks student messages as read")
    void labGetMessagesMarksReadAndReturnsMessages() throws Exception {
        MessageDao dao = mock(MessageDao.class);
        MessageService service = new MessageService(dao);

        UUID threadId = UUID.randomUUID();
        UUID labId = UUID.randomUUID();
        UUID labUserId = UUID.randomUUID();
        List<Map<String, Object>> expected = List.of(Map.of("id", UUID.randomUUID(), "content", "Hi!"));

        when(dao.isThreadOwnedByLab(threadId, labId)).thenReturn(true);
        when(dao.findMessagesByThread(threadId)).thenReturn(expected);

        List<Map<String, Object>> result = service.getLabMessages(threadId, labId, labUserId);

        assertEquals(expected, result);
        verify(dao).ensureParticipant(threadId, labUserId);
        verify(dao).markMessagesAsRead(threadId, labUserId);
    }

    @Test
    @DisplayName("Deleting someone else's message fails for both lab and student")
    void cannotDeleteOtherUsersMessage() throws Exception {
        MessageDao dao = mock(MessageDao.class);
        MessageService service = new MessageService(dao);

        UUID threadId = UUID.randomUUID();
        UUID labId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID msgId = UUID.randomUUID();

        when(dao.isThreadOwnedByLab(threadId, labId)).thenReturn(true);
        when(dao.isParticipant(threadId, userId)).thenReturn(true);
        when(dao.deleteMessage(msgId, threadId, userId)).thenReturn(false);

        assertThrows(IllegalArgumentException.class,
                () -> service.deleteLabMessage(threadId, labId, msgId, userId));
        assertThrows(IllegalArgumentException.class,
                () -> service.deleteMessage(threadId, msgId, userId));
    }

    @Test
    @DisplayName("Lab cannot send an empty message")
    void labCannotSendEmptyMessage() throws Exception {
        MessageDao dao = mock(MessageDao.class);
        MessageService service = new MessageService(dao);

        UUID threadId = UUID.randomUUID();
        UUID labId = UUID.randomUUID();
        UUID labUserId = UUID.randomUUID();
        when(dao.isThreadOwnedByLab(threadId, labId)).thenReturn(true);

        assertThrows(IllegalArgumentException.class,
                () -> service.sendLabMessage(threadId, labId, labUserId, "   "));
        verify(dao, never()).sendMessage(any(), any(), any());
    }
}
