package com.fitwell.api.messages;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.service.GeminiClient;
import com.fitwell.service.MessageAssistantService;
import com.fitwell.service.MessageService;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class MessageHandler {

    private final MessageService messageService;
    private final MessageAssistantService assistantService;

    public MessageHandler(MessageService messageService) {
        this(messageService, null);
    }

    public MessageHandler(MessageService messageService, MessageAssistantService assistantService) {
        this.messageService = messageService;
        this.assistantService = assistantService;
    }

    public HttpResponse getConversations(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);

        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        return HttpResponse.ok(Map.of(
                "conversations",
                messageService.getConversations(auth.getUserId())));
    }

    public HttpResponse getMessages(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);

        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }
        try {
            List<Map<String, Object>> messages = messageService.getMessages(threadId, auth.getUserId());

            return HttpResponse.ok(Map.of("messages", messages));

        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound(e.getMessage());
        }
    }

    public HttpResponse sendMessage(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);

        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }

        record SendMessageRequest(String content) {
        }

        SendMessageRequest req = ctx.parseJsonBody(SendMessageRequest.class);

        if (req == null || req.content() == null || req.content().isBlank()) {
            return HttpResponse.badRequest("Message content is required");
        }

        try {
            UUID messageId = messageService.sendMessage(
                    threadId,
                    auth.getUserId(),
                    req.content());

            return HttpResponse.created(Map.of(
                    "message", "Message sent successfully",
                    "messageId", messageId));

        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound("Conversation not found");
        }

    }

    public HttpResponse deleteMessage(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);

        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID threadId;
        UUID messageId;

        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
            messageId = UUID.fromString(ctx.getPathParam("messageId"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid ID");
        }

        try {
            messageService.deleteMessage(
                    threadId,
                    messageId,
                    auth.getUserId());

            return HttpResponse.ok(Map.of(
                    "message", "Message deleted successfully"));

        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound(e.getMessage());
        }
    }

    public HttpResponse getLabConversations(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (auth.labId() == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        return HttpResponse.ok(Map.of(
                "conversations",
                messageService.getLabConversations(auth.labId(), auth.getUserId())));
    }

    public HttpResponse getLabMessages(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (auth.labId() == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }
        try {
            List<Map<String, Object>> messages = messageService.getLabMessages(
                    threadId, auth.labId(), auth.getUserId());
            return HttpResponse.ok(Map.of("messages", messages));
        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound("Conversation not found");
        }
    }

    public HttpResponse sendLabMessage(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (auth.labId() == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }
        record SendMessageRequest(String content) {
        }
        SendMessageRequest req = ctx.parseJsonBody(SendMessageRequest.class);
        if (req == null || req.content() == null || req.content().isBlank()) {
            return HttpResponse.badRequest("Message content is required");
        }
        try {
            UUID messageId = messageService.sendLabMessage(
                    threadId, auth.labId(), auth.getUserId(), req.content());
            return HttpResponse.created(Map.of(
                    "message", "Message sent successfully",
                    "messageId", messageId));
        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound("Conversation not found");
        }
    }

    public HttpResponse deleteLabMessage(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (auth.labId() == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID threadId;
        UUID messageId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
            messageId = UUID.fromString(ctx.getPathParam("messageId"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid ID");
        }
        try {
            messageService.deleteLabMessage(threadId, auth.labId(), messageId, auth.getUserId());
            return HttpResponse.ok(Map.of("message", "Message deleted successfully"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound(e.getMessage());
        }
    }

    public HttpResponse getStudentAssistant(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (assistantService == null) {
            return HttpResponse.error(
                    com.fitwell.core.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "AI assistant is not configured on the server.");
        }
        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }
        boolean refresh = readRefreshFlag(ctx);
        try {
            return HttpResponse.ok(assistantService.analyzeStudentThread(threadId, auth.getUserId(), refresh));
        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound("Conversation not found");
        } catch (GeminiClient.GeminiException e) {
            return HttpResponse.error(e.getStatus(), e.getMessage());
        }
    }

    public HttpResponse getLabAssistant(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        if (auth.labId() == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        if (assistantService == null) {
            return HttpResponse.error(
                    com.fitwell.core.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "AI assistant is not configured on the server.");
        }
        UUID threadId;
        try {
            threadId = UUID.fromString(ctx.getPathParam("id"));
        } catch (Exception e) {
            return HttpResponse.badRequest("Invalid conversation ID");
        }
        boolean refresh = readRefreshFlag(ctx);
        try {
            return HttpResponse.ok(assistantService.analyzeLabThread(threadId, auth.labId(), auth.getUserId(), refresh));
        } catch (IllegalArgumentException e) {
            return HttpResponse.notFound("Conversation not found");
        } catch (GeminiClient.GeminiException e) {
            return HttpResponse.error(e.getStatus(), e.getMessage());
        }
    }

    private static boolean readRefreshFlag(RequestContext ctx) {
        try {
            record RefreshReq(Boolean refresh) {}
            String raw = ctx.getBodyAsString();
            if (raw == null || raw.isBlank()) return false;
            RefreshReq req = ctx.parseJsonBody(RefreshReq.class);
            return req != null && Boolean.TRUE.equals(req.refresh());
        } catch (Exception e) {
            return false;
        }
    }

}