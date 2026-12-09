
export const handler = async (event) => {
  const reply = (statusCode, data) => ({
    statusCode,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(data)
  });

  if (event.httpMethod !== "POST") {
    return reply(405, { error: "POST required" });
  }

  const key = process.env.GEMINI_API_KEY;

  if (!key) {
    return reply(503, {
      error: "GEMINI_API_KEY not configured"
    });
  }

  try {
    const { prompt, photo, lang } =
      JSON.parse(event.body || "{}");

    if (typeof prompt !== "string" ||
        !prompt.trim() ||
        prompt.length > 5000) {
      return reply(400, {
        error: "Invalid prompt"
      });
    }

    const parts = [{ text: prompt }];

    if (photo) {
      const match = photo.match(
        /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
      );

      if (!match || match[2].length > 4000000) {
        return reply(400, {
          error: "Use JPEG, PNG or WebP up to 3 MB"
        });
      }

      parts.push({
        inlineData: {
          mimeType: match[1],
          data: match[2]
        }
      });
    }

    const model =
      process.env.GEMINI_MODEL ||
      "gemini-3.1-flash-lite";

    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent";

    const language =
      lang === "ru" ? "Russian" : "Kazakh";

    const body = {
      systemInstruction: {
        parts: [{
          text:
            "You are QARMAQSHY AI, an educational ecology and agriculture assistant for Qarmaqshy district, Kazakhstan. Reply in " +
            language +
            ". Give practical recommendations. Do not invent statistics, market prices or diagnoses. Explain uncertainty."
        }]
      },
      contents: [{
        role: "user",
        parts: parts
      }],
      generationConfig: {
        maxOutputTokens: 4096,
        thinkingConfig: {
          thinkingLevel: "MINIMAL"
        }
      }
    };

    let response;
    let data;

    for (let attempt = 0; attempt < 1; attempt++) {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000)
      });

      data = await response.json();

      if (response.ok) break;

      if (response.status !== 503) break;

      if (attempt < 2) {
        await new Promise(resolve =>
          setTimeout(resolve, 1000 * (attempt + 1))
        );
      }
    }

    if (!response.ok) {
      return reply(502, {
        error:
          "Gemini HTTP " +
          response.status +
          ": " +
          (data.error?.status || "API error")
      });
    }

    const text = (data.candidates || [])
      .flatMap(c => c.content?.parts || [])
      .filter(p => !p.thought)
      .map(p => p.text || "")
      .join("\n")
      .trim();

    if (!text) {
      return reply(502, {
        error:
          "No model response: " +
          (data.candidates?.[0]?.finishReason ||
           data.promptFeedback?.blockReason ||
           "Unknown reason")
      });
    }

    return reply(200, { text });

  } catch (error) {
    console.error("AI request failed:", error.name);

    return reply(502, {
      error: "Request failed: " + error.name
    });
  }
};
