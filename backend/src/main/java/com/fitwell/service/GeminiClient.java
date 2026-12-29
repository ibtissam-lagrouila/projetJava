package com.fitwell.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitwell.core.http.HttpStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class GeminiClient {

    private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);

    public static final String DEFAULT_MODEL = "gemini-3.7-flash";
    public static final Duration DEFAULT_TIMEOUT = Duration.ofSeconds(30);
    private static final String API_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
    private static final Pattern VALID_MODEL_NAME = Pattern.compile("^[a-zA-Z0-9._-]{1,80}$");

    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}");
    private static final Pattern PHONE_PATTERN =
            Pattern.compile("(?<!\\d)(?:\\+?\\d{1,3}[\\s.-]?)?(?:\\(?0?\\d{1,3}\\)?[\\s.-]?)(?:\\d[\\s.-]?){6,11}\\d(?!\\d)");
    private static final Pattern ISO_DATE_PATTERN =
            Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final HttpClient httpClient;
    private final String apiKey;
    private final String model;
    private final Duration timeout;

    public static final class GeminiException extends RuntimeException {
        private final HttpStatus status;

        public GeminiException(HttpStatus status, String message) {
            super(message);
            this.status = status;
        }

        public HttpStatus getStatus() {
            return status;
        }
    }

    public GeminiClient() {
        this(
                HttpClient.newBuilder()
                        .version(HttpClient.Version.HTTP_1_1)
                        .connectTimeout(Duration.ofSeconds(10))
                        .build(),
                System.getenv("GEMINI_API_KEY"),
                System.getenv("GEMINI_MODEL"),
                DEFAULT_TIMEOUT
        );
    }

    public GeminiClient(HttpClient httpClient, String apiKey, String model, Duration timeout) {
        this.httpClient = Objects.requireNonNull(httpClient, "httpClient");
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.model = resolveModel(model);
        this.timeout = timeout != null ? timeout : DEFAULT_TIMEOUT;
    }

    public String getModel() {
        return model;
    }

    public Duration getTimeout() {
        return timeout;
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }

    private static String resolveModel(String configured) {
        if (configured == null || configured.isBlank()) {
            return DEFAULT_MODEL;
        }
        String trimmed = configured.trim();
        return VALID_MODEL_NAME.matcher(trimmed).matches() ? trimmed : DEFAULT_MODEL;
    }

    public static String sanitizePersonalData(String input) {
        if (input == null || input.isBlank()) {
            return "";
        }
        String withoutEmails = EMAIL_PATTERN.matcher(input).replaceAll("[REDACTED_EMAIL]");
        Matcher m = PHONE_PATTERN.matcher(withoutEmails);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String candidate = m.group();
            if (ISO_DATE_PATTERN.matcher(candidate.trim()).matches()) {
                m.appendReplacement(sb, Matcher.quoteReplacement(candidate));
            } else {
                String digitsOnly = candidate.replaceAll("\\D", "");
                if (digitsOnly.length() >= 9 && digitsOnly.length() <= 15) {
                    m.appendReplacement(sb, "[REDACTED_PHONE]");
                } else {
                    m.appendReplacement(sb, Matcher.quoteReplacement(candidate));
                }
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }

    public static String sanitizeNamesAndPii(String input, Collection<String> namesToStrip) {
        String sanitized = sanitizePersonalData(input);
        if (sanitized.isEmpty() || namesToStrip == null || namesToStrip.isEmpty()) {
            return sanitized;
        }
        List<String> patterns = new ArrayList<>();
        for (String raw : namesToStrip) {
            if (raw == null || raw.isBlank()) continue;
            String trimmed = raw.trim();
            if (trimmed.length() >= 3) {
                patterns.add(trimmed);
            }
            // Strip individual name parts (first/last name) of length >= 3
            for (String token : trimmed.split("[\\s,._-]+")) {
                if (token.length() >= 3 && !token.equalsIgnoreCase("lab") && !token.equalsIgnoreCase("unit")) {
                    patterns.add(token);
                }
            }
        }
        // Longest names first so full names match cleanly before individual tokens
        patterns.sort(Comparator.comparingInt(String::length).reversed());
        Set<String> seen = new HashSet<>();
        for (String name : patterns) {
            String key = name.toLowerCase(Locale.ROOT);
            if (!seen.add(key)) continue;
            Pattern p = Pattern.compile("(?i)(?<![\\p{L}\\p{N}])" + Pattern.quote(name) + "(?![\\p{L}\\p{N}])");
            sanitized = p.matcher(sanitized).replaceAll("[REDACTED_NAME]");
        }
        return sanitized;
    }

    public String buildRequestBody(String systemInstruction, String userPrompt, Map<String, Object> responseSchema, double temperature) throws IOException {
        Map<String, Object> generationConfig = new LinkedHashMap<>();
        generationConfig.put("temperature", temperature);
        generationConfig.put("responseMimeType", "application/json");
        generationConfig.put("responseSchema", responseSchema);
        if (model.startsWith("gemini-3")) {
            generationConfig.put("thinkingConfig", Map.of("thinkingLevel", "LOW"));
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("systemInstruction", Map.of(
                "parts", List.of(Map.of("text", systemInstruction))
        ));
        payload.put("contents", List.of(Map.of(
                "role", "user",
                "parts", List.of(Map.of("text", userPrompt))
        )));
        payload.put("generationConfig", generationConfig);
        return MAPPER.writeValueAsString(payload);
    }

    public JsonNode generateJson(String systemInstruction, String userPrompt, Map<String, Object> responseSchema, double temperature) {
        if (apiKey.isEmpty()) {
            throw new GeminiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Gemini API key is not configured on the server.");
        }

        String requestBody;
        try {
            requestBody = buildRequestBody(systemInstruction, userPrompt, responseSchema, temperature);
        } catch (IOException e) {
            throw new GeminiException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Failed to prepare AI request.");
        }

        URI uri = URI.create(API_BASE + model + ":generateContent");
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(timeout)
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(requestBody, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response;
        try {
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (HttpTimeoutException e) {
            log.warn("Gemini request timed out (model={})", model);
            throw new GeminiException(HttpStatus.GATEWAY_TIMEOUT,
                    "The AI request timed out. Please try again.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.warn("Gemini request interrupted (model={})", model);
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "The AI request was interrupted.");
        } catch (IOException e) {
            log.warn("Gemini network error (model={}, type={})", model, e.getClass().getSimpleName());
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "Unable to reach the Gemini AI service. Please try again later.");
        }

        int code = response.statusCode();
        if (code == 429) {
            log.warn("Gemini API quota exceeded (HTTP 429, model={})", model);
            throw new GeminiException(HttpStatus.TOO_MANY_REQUESTS,
                    "Gemini API quota exceeded. Please wait and try again later.");
        }
        if (code == 401 || code == 403) {
            log.warn("Gemini API authentication rejected (HTTP {}, model={})", code, model);
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "Gemini API rejected the server credentials.");
        }
        if (code == 404) {
            log.warn("Gemini model not found (HTTP 404, model={})", model);
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "The configured Gemini model was not found.");
        }
        if (code < 200 || code >= 300) {
            log.warn("Gemini API returned unexpected status HTTP {} (model={})", code, model);
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "Gemini AI service returned an error (HTTP " + code + ").");
        }

        return extractJsonPayload(response.body());
    }

    public JsonNode extractJsonPayload(String responseBody) {
        if (responseBody == null || responseBody.isBlank()) {
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "Gemini AI service returned an empty response.");
        }
        try {
            JsonNode root = MAPPER.readTree(responseBody);
            JsonNode candidates = root.path("candidates");
            if (!candidates.isArray() || candidates.isEmpty()) {
                throw new GeminiException(HttpStatus.BAD_GATEWAY,
                        "Gemini AI service returned no analysis candidates.");
            }
            JsonNode parts = candidates.get(0).path("content").path("parts");
            if (!parts.isArray() || parts.isEmpty()) {
                throw new GeminiException(HttpStatus.BAD_GATEWAY,
                        "Gemini AI service returned an incomplete response.");
            }
            String rawJson = parts.get(0).path("text").asText(null);
            if (rawJson == null || rawJson.isBlank()) {
                throw new GeminiException(HttpStatus.BAD_GATEWAY,
                        "Gemini AI service returned empty response text.");
            }
            JsonNode payload = MAPPER.readTree(rawJson);
            if (!payload.isObject()) {
                throw new GeminiException(HttpStatus.BAD_GATEWAY,
                        "Gemini AI service returned a non-object JSON payload.");
            }
            return payload;
        } catch (GeminiException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Failed to parse Gemini JSON response (type={})", e.getClass().getSimpleName());
            throw new GeminiException(HttpStatus.BAD_GATEWAY,
                    "Gemini AI service returned an invalid JSON response.");
        }
    }
}
