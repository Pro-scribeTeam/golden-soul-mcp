#!/usr/bin/env node
/**
 * Golden Soul Studio — MCP Server
 * Connects Claude to WaveSpeed AI via Golden Soul Studio's API patterns.
 * Transport: stdio (Claude Desktop)
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// ── Load .env (no external dotenv dep needed) ─────────────────────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
try {
  const raw = readFileSync(join(__dirname, ".env"), "utf8");
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    const val = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) process.env[key] = val;
  }
} catch { /* .env optional if env vars set externally */ }

// ── Constants ─────────────────────────────────────────────────────────────────
const WAVESPEED_BASE = "https://api.wavespeed.ai/api/v3";
const STUDIO_URL     = "https://golden-soul-studio.vercel.app";

const getKey = () => {
  const k = process.env.WAVESPEED_API_KEY;
  if (!k || k === "your_key_here") throw new Error("WAVESPEED_API_KEY not set in .env");
  return k;
};

// ── Model maps (mirrors Golden Soul Studio source: lib/wavespeed.ts + routes) ─

const IMAGE_MODELS = {
  "nano-banana-pro":  "wavespeed-ai/flux-kontext-max/text-to-image",
  "nano-banana-2":    "wavespeed-ai/flux-2-klein-9b/text-to-image",
  "flux-dev":         "wavespeed-ai/flux-dev",
  "flux-kontext-max": "wavespeed-ai/flux-kontext-max/text-to-image",
  "flux-kontext-pro": "wavespeed-ai/flux-kontext-pro/text-to-image",
  "gpt-image-2":      "openai/gpt-image-2/text-to-image",
};

// Edit (image-to-image) model IDs — mirrors app/api/wavespeed/edit/route.ts
// WaveSpeed field: FLUX Kontext → `image` (string); Nano Banana → `images` (array)
const EDIT_MODELS = {
  "nano-banana-pro":  "google/nano-banana-pro/edit",
  "nano-banana-2":    "google/nano-banana-2/edit",
  "flux-kontext-max": "wavespeed-ai/flux-kontext-max",
  "flux-kontext-pro": "wavespeed-ai/flux-kontext-pro",
  "flux-kontext-dev": "wavespeed-ai/flux-kontext-dev",
};
const NANO_BANANA_EDIT = new Set(["nano-banana-pro", "nano-banana-2"]);

const T2V_MODELS = {
  "seedance-2.0":      "bytedance/seedance-2.0/text-to-video",
  "seedance-2.0-fast": "bytedance/seedance-2.0-fast/text-to-video",
  "kling-v3":          "bytedance/seedance-2.0/text-to-video",
};

const I2V_MODELS = {
  "kling-i2v":    "kwaivgi/kling-v3.0-std/image-to-video",
  "wan-i2v":      "alibaba/wan-2.7/image-to-video",
  "ltx-i2v":      "lightricks/ltx-video/image-to-video",
  "seedance-i2v": "bytedance/seedance-2.0/image-to-video",
};

const MOTION_MODELS = {
  "steadydancer":    "wavespeed-ai/steady-dancer",
  "kling-motion-pro": "kwaivgi/kling-v2.6-pro/motion-control",
};

const LIPSYNC_MODELS = {
  "infinitetalk":       "wavespeed-ai/infinitetalk",
  "infinitetalk-video": "wavespeed-ai/infinitetalk/video-to-video",
};

const SIZE_MAP = {
  "512px":  "512*512",
  "1024px": "1024*1024",
  "2048px": "2048*2048",
  "4K":     "2048*2048",
};

const QUALITY_MAP = {
  standard: "720p",
  high:     "1080p",
  ultra:    "1080p",
};

// ── Color grade presets (from ColorGrading.tsx) ───────────────────────────────
const COLOR_PRESETS = {
  "golden-soul":     { name: "Golden Soul",       group: "Jeff M Dixon Brand", settings: { warmth: 35,  contrast: 15,  shadows: -10, highlights: 10,  saturation: 20,  vibrance: 15, grain: 10, vignette: 20, sharpness: 15, fade: 5,  tint: 5,   temperature: 30  } },
  "midnight-fedora": { name: "Midnight Fedora",   group: "Jeff M Dixon Brand", settings: { warmth: -20, contrast: 40,  shadows: -30, highlights: -10, saturation: -15, vibrance: 10, grain: 15, vignette: 40, sharpness: 20, fade: 0,  tint: -10, temperature: -15 } },
  "ivory-gospel":    { name: "Ivory Gospel",      group: "Jeff M Dixon Brand", settings: { warmth: 20,  contrast: -5,  shadows: 10,  highlights: 20,  saturation: -10, vibrance: 5,  grain: 5,  vignette: 10, sharpness: 10, fade: 10, tint: 5,   temperature: 15  } },
  "mint-memory":     { name: "Mint Memory",       group: "Jeff M Dixon Brand", settings: { warmth: -15, contrast: 10,  shadows: 5,   highlights: -5,  saturation: 10,  vibrance: 20, grain: 8,  vignette: 15, sharpness: 10, fade: 8,  tint: -20, temperature: -20 } },
  "fresno-gold":     { name: "Fresno Gold",       group: "Jeff M Dixon Brand", settings: { warmth: 40,  contrast: 20,  shadows: -15, highlights: 5,   saturation: 25,  vibrance: 20, grain: 20, vignette: 25, sharpness: 15, fade: 5,  tint: 10,  temperature: 35  } },
  "soul-hour":       { name: "Soul Hour",         group: "Jeff M Dixon Brand", settings: { warmth: 45,  contrast: 10,  shadows: -20, highlights: 15,  saturation: 30,  vibrance: 25, grain: 15, vignette: 30, sharpness: 10, fade: 0,  tint: 8,   temperature: 40  } },
  "kodak-500t":      { name: "Kodak Vision3 500T",group: "Cinematic",          settings: { warmth: 15,  contrast: 20,  shadows: -5,  highlights: -5,  saturation: 10,  vibrance: 5,  grain: 30, vignette: 15, sharpness: 5,  fade: 5,  tint: 5,   temperature: 10  } },
  "teal-orange":     { name: "Teal + Orange",     group: "Cinematic",          settings: { warmth: 10,  contrast: 25,  shadows: -15, highlights: 5,   saturation: 25,  vibrance: 30, grain: 5,  vignette: 15, sharpness: 15, fade: 0,  tint: -15, temperature: 5   } },
  "bleach-bypass":   { name: "Bleach Bypass",     group: "Cinematic",          settings: { warmth: -10, contrast: 50,  shadows: -20, highlights: -10, saturation: -40, vibrance: -20,grain: 25, vignette: 20, sharpness: 30, fade: 0,  tint: 0,   temperature: -5  } },
  "warm-rnb":        { name: "Warm RnB",          group: "Music Video",        settings: { warmth: 30,  contrast: 15,  shadows: -5,  highlights: 10,  saturation: 20,  vibrance: 15, grain: 8,  vignette: 15, sharpness: 10, fade: 5,  tint: 8,   temperature: 25  } },
  "gospel-light":    { name: "Gospel Light",      group: "Music Video",        settings: { warmth: 25,  contrast: -10, shadows: 20,  highlights: 30,  saturation: -5,  vibrance: 10, grain: 5,  vignette: 5,  sharpness: 5,  fade: 15, tint: 5,   temperature: 20  } },
  "golden-hour":     { name: "Golden Hour",       group: "Natural",            settings: { warmth: 50,  contrast: 5,   shadows: -10, highlights: 20,  saturation: 35,  vibrance: 30, grain: 5,  vignette: 15, sharpness: 5,  fade: 0,  tint: 10,  temperature: 45  } },
  "blue-hour":       { name: "Blue Hour",         group: "Natural",            settings: { warmth: -35, contrast: 10,  shadows: -5,  highlights: -10, saturation: 15,  vibrance: 20, grain: 8,  vignette: 20, sharpness: 10, fade: 5,  tint: -20, temperature: -30 } },
};

// ── WaveSpeed API helpers ─────────────────────────────────────────────────────

async function wavePost(modelId, input) {
  const res = await fetch(`${WAVESPEED_BASE}/${modelId}`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${getKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`WaveSpeed ${res.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text);
  const id = json.data?.id || json.id;
  if (!id) throw new Error(`No request ID returned from WaveSpeed. Response: ${text.slice(0, 200)}`);
  return id;
}

async function wavePoll(requestId, timeoutMs = 300_000) {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000 + attempt * 200)); // slight backoff
    attempt++;
    const res = await fetch(`${WAVESPEED_BASE}/predictions/${requestId}/result`, {
      headers: { "Authorization": `Bearer ${getKey()}` },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`WaveSpeed poll ${res.status}: ${text.slice(0, 300)}`);
    const json = JSON.parse(text);
    const data = json.data || json;
    if (data.status === "completed" || (data.outputs && data.outputs.length > 0)) {
      return { outputs: data.outputs || [], requestId };
    }
    if (data.status === "failed") throw new Error(data.error || "WaveSpeed generation failed");
  }
  throw new Error(`Timed out after ${Math.round(timeoutMs / 60000)} minutes waiting for result`);
}

async function run(modelId, input, timeoutMs = 300_000) {
  const requestId = await wavePost(modelId, input);
  return wavePoll(requestId, timeoutMs);
}

// ── Supabase save via studio endpoint ─────────────────────────────────────────
// Calls the studio's own /api/supabase/save route — same path the frontend uses.
// Table: studio_outputs  Columns: section, model, prompt, settings, output_url, user_id, created_at

async function saveOutput({ section, model, prompt, settings, output_url }) {
  try {
    const res = await fetch(`${STUDIO_URL}/api/supabase/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        section,
        model,
        prompt:     prompt || "",
        settings:   settings || {},
        output_url,
        user_id:    "jeff_dixon",
        created_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      console.error(`[Golden Soul MCP] saveOutput failed ${res.status}: ${t.slice(0, 200)}`);
    }
  } catch (e) {
    // Non-fatal — log but never block the tool response
    console.error("[Golden Soul MCP] saveOutput error:", e.message);
  }
}

function buildCssFilter(s) {
  return [
    `brightness(${(1 + s.highlights / 200).toFixed(3)})`,
    `contrast(${(1 + s.contrast / 100).toFixed(3)})`,
    `saturate(${(1 + s.saturation / 100).toFixed(3)})`,
    `hue-rotate(${s.tint}deg)`,
    `sepia(${(Math.max(0, s.warmth) / 200).toFixed(3)})`,
  ].join(" ");
}

function ok(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function err(msg) {
  return { content: [{ type: "text", text: `Error: ${msg}` }], isError: true };
}

// ── MCP Server ────────────────────────────────────────────────────────────────

const server = new Server(
  { name: "golden-soul-studio", version: "1.1.0" },
  { capabilities: { tools: {} } }
);

// ── Tool definitions ──────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "generate_image",
      description:
        "Generate AI images via Golden Soul Studio (WaveSpeed AI). Optimized for Jeff M Dixon's brand — warm amber, cinematic 35mm, Golden Soul aesthetic. Returns image URL(s) when complete.",
      inputSchema: {
        type: "object",
        required: ["prompt"],
        properties: {
          prompt: {
            type: "string",
            description: "Image generation prompt. For Jeff M Dixon photos use: 'Black male R&B artist in his late 30s, black fedora, dark charcoal suit, golden hour lighting, cinematic 35mm'",
          },
          model: {
            type: "string",
            description: "nano-banana-pro (default, best for Jeff) | nano-banana-2 | flux-dev | flux-kontext-max | flux-kontext-pro | gpt-image-2",
            default: "nano-banana-pro",
          },
          resolution: {
            type: "string",
            description: "512px | 1024px (default) | 2048px | 4K",
            default: "1024px",
          },
          lighting_preset: {
            type: "string",
            description: "Optional lighting description appended to prompt (e.g. 'golden hour warm backlight, Fresno California')",
          },
          style_intensity: {
            type: "number",
            description: "Style guidance strength 0-100 (default 50). Higher = more stylized.",
            default: 50,
          },
          variations: {
            type: "number",
            description: "Number of images to generate: 1-4 (default 1)",
            default: 1,
          },
          reference_image_url: {
            type: "string",
            description: "URL of a reference/source image to edit or remix. Providing this switches to image-to-image mode using FLUX Kontext or Nano Banana edit models. The prompt describes what to change. Best models: nano-banana-pro (uses `images` array), flux-kontext-max (uses `image` string).",
          },
          edit_strength: {
            type: "number",
            description: "Only used when reference_image_url is set. 0-100: how strongly to apply the edit (default 80). Lower = stays closer to original, higher = bigger change. Maps to guidance_scale 1–20 for FLUX Kontext.",
            default: 80,
          },
        },
      },
    },
    {
      name: "generate_video",
      description:
        "Generate cinematic videos via Golden Soul Studio. Supports text-to-video and image-to-video (provide image_url to animate a still). Returns video URL when complete. Typical wait: 1-4 minutes.",
      inputSchema: {
        type: "object",
        required: ["prompt"],
        properties: {
          prompt: {
            type: "string",
            description: "Video scene description. For Jeff: 'Black male R&B artist in fedora, golden hour, soulful expression, cinematic'",
          },
          model: {
            type: "string",
            description: "Text-to-video: seedance-2.0 (default) | seedance-2.0-fast | kling-v3. Image-to-video: kling-i2v | wan-i2v | ltx-i2v | seedance-i2v",
            default: "seedance-2.0",
          },
          duration: {
            type: "number",
            description: "Duration in seconds (2-20, default 5)",
            default: 5,
          },
          aspect_ratio: {
            type: "string",
            description: "16:9 (default, landscape) | 9:16 (portrait/TikTok) | 1:1 | 4:5",
            default: "16:9",
          },
          camera_movement: {
            type: "string",
            description: "Camera direction appended to prompt (e.g. 'slow dolly push in', 'orbit 360 clockwise', 'crane up reveal')",
          },
          color_grade: {
            type: "string",
            description: "Color grade appended to prompt (e.g. 'golden soul warm amber', 'teal and orange cinematic')",
          },
          quality: {
            type: "string",
            description: "standard (720p, default) | high (1080p) | ultra (1080p max quality)",
            default: "standard",
          },
          image_url: {
            type: "string",
            description: "URL of a starting frame image. Providing this switches to image-to-video mode — the video animates from this image. Use kling-i2v model for best results.",
          },
        },
      },
    },
    {
      name: "motion_transfer",
      description:
        "Transfer motion from a driving video onto a character image using WaveSpeed SteadyDancer. Keeps Jeff's appearance while applying choreography or movement from a reference video.",
      inputSchema: {
        type: "object",
        required: ["character_image_url", "driving_video_url"],
        properties: {
          character_image_url: {
            type: "string",
            description: "URL of the character/subject image (e.g. Jeff M Dixon photo)",
          },
          driving_video_url: {
            type: "string",
            description: "URL of the reference video whose motion/choreography to transfer",
          },
          model: {
            type: "string",
            description: "steadydancer (default) | kling-motion-pro",
            default: "steadydancer",
          },
          identity_strength: {
            type: "number",
            description: "0-100: how strongly to preserve the character's appearance (default 75)",
            default: 75,
          },
          motion_intensity: {
            type: "number",
            description: "0-100: strength of the motion transfer (default 75)",
            default: 75,
          },
        },
      },
    },
    {
      name: "lip_sync",
      description:
        "Sync lip movements on a video or photo to an audio track using WaveSpeed InfiniteTalk. Use for animating Jeff M Dixon photos/videos to his vocal tracks.",
      inputSchema: {
        type: "object",
        required: ["video_or_photo_url", "audio_url"],
        properties: {
          video_or_photo_url: {
            type: "string",
            description: "URL of the video or photo to animate with lip sync",
          },
          audio_url: {
            type: "string",
            description: "URL of the audio file (.mp3, .wav, .m4a) to sync to. Can be a Jeff M Dixon track URL or any public audio URL.",
          },
          model: {
            type: "string",
            description: "infinitetalk (photo → talking head, default) | infinitetalk-video (video → re-synced video)",
            default: "infinitetalk",
          },
          expression_intensity: {
            type: "number",
            description: "0-100: intensity of facial expressions during sync (default 60)",
            default: 60,
          },
        },
      },
    },
    {
      name: "color_grade",
      description:
        "Get Golden Soul Studio color grading preset settings. Returns the exact CSS filter and adjustment values for any brand or cinematic preset. Apply in the studio UI or use the CSS filter directly in any image/video editor.",
      inputSchema: {
        type: "object",
        required: ["preset"],
        properties: {
          preset: {
            type: "string",
            description:
              "Jeff M Dixon Brand: golden-soul | midnight-fedora | ivory-gospel | mint-memory | fresno-gold | soul-hour. Cinematic: kodak-500t | teal-orange | bleach-bypass. Music Video: warm-rnb | gospel-light. Natural: golden-hour | blue-hour",
          },
          manual_adjustments: {
            type: "object",
            description:
              "Optional overrides on top of the preset. Keys: warmth, contrast, shadows, highlights, saturation, vibrance, grain, vignette, sharpness, fade, tint, temperature (each -100 to 100)",
          },
        },
      },
    },
    {
      name: "get_output_history",
      description:
        "Retrieve previously generated assets from Golden Soul Studio's output history (stored in Supabase). Returns URLs, prompts, models, and timestamps.",
      inputSchema: {
        type: "object",
        properties: {
          limit: {
            type: "number",
            description: "Number of results to return (default 10, max 50)",
            default: 10,
          },
          section: {
            type: "string",
            description: "Filter by type: image | video | motion | lipsync | edit | upscale | removebg | all (default)",
            default: "all",
          },
        },
      },
    },
  ],
}));

// ── Tool handlers ─────────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    switch (name) {

      // ── generate_image ───────────────────────────────────────────────────────
      case "generate_image": {
        const {
          prompt,
          model = "nano-banana-pro",
          resolution = "1024px",
          lighting_preset,
          style_intensity = 50,
          variations = 1,
          reference_image_url,
          edit_strength = 80,
        } = args;

        const fullPrompt = lighting_preset ? `${prompt}, ${lighting_preset}` : String(prompt);
        const hasRef = Boolean(reference_image_url);

        let modelId, input, section;

        if (hasRef) {
          // ── Image-to-image edit mode ──────────────────────────────────────────
          // Mirrors app/api/wavespeed/edit/route.ts exactly
          modelId = EDIT_MODELS[model] || "wavespeed-ai/flux-kontext-max";
          section = "edit";
          if (NANO_BANANA_EDIT.has(String(model))) {
            // Nano Banana: `images` array + resolution string
            input = {
              images:     [String(reference_image_url)],
              prompt:     fullPrompt,
              resolution: "2k",
            };
          } else {
            // FLUX Kontext: `image` string + guidance_scale (1–20)
            const guidanceScale = 1 + (Number(edit_strength) / 100) * 19;
            input = {
              image:          String(reference_image_url),
              prompt:         fullPrompt,
              guidance_scale: Math.round(guidanceScale * 10) / 10,
            };
          }
        } else {
          // ── Text-to-image mode ────────────────────────────────────────────────
          modelId = IMAGE_MODELS[model] || "wavespeed-ai/flux-2-klein-9b/text-to-image";
          section = "image";
          input = {
            prompt:           fullPrompt,
            size:             SIZE_MAP[resolution] || "1024*1024",
            num_images:       Math.min(4, Math.max(1, Number(variations))),
            seed:             -1,
            enable_sync_mode: false,
            guidance_scale:   3.5 + (Number(style_intensity) / 100) * 3.5,
          };
        }

        const result = await run(modelId, input);

        for (const url of result.outputs) {
          await saveOutput({
            section,
            model:      modelId,
            prompt:     fullPrompt,
            settings:   hasRef
              ? { reference_image_url, edit_strength: Number(edit_strength), model }
              : { resolution, variations: Number(variations), style_intensity: Number(style_intensity) },
            output_url: url,
          });
        }

        return ok({
          success: true,
          tool: "generate_image",
          mode: hasRef ? "image-to-image edit" : "text-to-image",
          model: modelId,
          prompt: fullPrompt,
          ...(hasRef ? { reference_image_url, edit_strength: Number(edit_strength) } : { resolution }),
          count: result.outputs.length,
          outputs: result.outputs,
          saved_to_history: true,
          studio_url: `${STUDIO_URL}/image`,
        });
      }

      // ── generate_video ───────────────────────────────────────────────────────
      case "generate_video": {
        const {
          prompt,
          model = "seedance-2.0",
          duration = 5,
          aspect_ratio = "16:9",
          camera_movement,
          color_grade,
          quality = "standard",
          image_url,
        } = args;

        const hasImage = Boolean(image_url);
        const modelId = hasImage
          ? (I2V_MODELS[model] || "kwaivgi/kling-v3.0-std/image-to-video")
          : (T2V_MODELS[model] || "bytedance/seedance-2.0/text-to-video");

        const parts = [String(prompt)];
        if (camera_movement) parts.push(`Camera: ${camera_movement}`);
        if (color_grade) parts.push(`Color grade: ${color_grade}`);
        const fullPrompt = parts.join(". ");

        const input = {
          prompt: fullPrompt,
          duration: Math.min(15, Math.max(4, Number(duration))),
          resolution: QUALITY_MAP[quality] || "720p",
          aspect_ratio: aspect_ratio || "16:9",
        };
        if (hasImage) input.image_url = image_url;

        const result = await run(modelId, input, 480_000); // 8 min timeout

        for (const url of result.outputs) {
          await saveOutput({
            section:    "video",
            model:      modelId,
            prompt:     fullPrompt,
            settings:   { duration: Number(duration), quality, aspect_ratio, camera_movement, color_grade, mode: hasImage ? "image-to-video" : "text-to-video" },
            output_url: url,
          });
        }

        return ok({
          success: true,
          tool: "generate_video",
          mode: hasImage ? "image-to-video" : "text-to-video",
          model: modelId,
          prompt: fullPrompt,
          duration,
          aspect_ratio,
          outputs: result.outputs,
          saved_to_history: true,
          studio_url: `${STUDIO_URL}/video`,
        });
      }

      // ── motion_transfer ──────────────────────────────────────────────────────
      case "motion_transfer": {
        const {
          character_image_url,
          driving_video_url,
          model = "steadydancer",
          identity_strength = 75,
          motion_intensity = 75,
        } = args;

        const modelId = MOTION_MODELS[model] || "wavespeed-ai/steady-dancer";

        const result = await run(modelId, {
          image_url:         String(character_image_url),
          video_url:         String(driving_video_url),
          identity_strength: Number(identity_strength) / 100,
          motion_strength:   Number(motion_intensity) / 100,
        }, 480_000);

        for (const url of result.outputs) {
          await saveOutput({
            section:    "motion",
            model:      modelId,
            prompt:     "",
            settings:   { character_image_url, driving_video_url, identity_strength: Number(identity_strength), motion_intensity: Number(motion_intensity) },
            output_url: url,
          });
        }

        return ok({
          success: true,
          tool: "motion_transfer",
          model: modelId,
          outputs: result.outputs,
          saved_to_history: true,
          studio_url: `${STUDIO_URL}/motion`,
        });
      }

      // ── lip_sync ─────────────────────────────────────────────────────────────
      case "lip_sync": {
        const {
          video_or_photo_url,
          audio_url,
          model = "infinitetalk",
          expression_intensity = 60,
        } = args;

        const modelId = LIPSYNC_MODELS[model] || "wavespeed-ai/infinitetalk/video-to-video";

        const result = await run(modelId, {
          video_url:            String(video_or_photo_url),
          audio_url:            String(audio_url),
          sync_mode:            "auto",
          expression_intensity: Number(expression_intensity) / 100,
        }, 480_000);

        for (const url of result.outputs) {
          await saveOutput({
            section:    "lipsync",
            model:      modelId,
            prompt:     "",
            settings:   { video_or_photo_url, audio_url, expression_intensity: Number(expression_intensity) },
            output_url: url,
          });
        }

        return ok({
          success: true,
          tool: "lip_sync",
          model: modelId,
          outputs: result.outputs,
          saved_to_history: true,
          studio_url: `${STUDIO_URL}/lipsync`,
        });
      }

      // ── color_grade ──────────────────────────────────────────────────────────
      case "color_grade": {
        const { preset, manual_adjustments } = args;
        const base = COLOR_PRESETS[String(preset)];
        if (!base) {
          return err(
            `Unknown preset "${preset}". Available: ${Object.keys(COLOR_PRESETS).join(", ")}`
          );
        }
        const settings = manual_adjustments
          ? { ...base.settings, ...manual_adjustments }
          : { ...base.settings };

        return ok({
          success: true,
          tool: "color_grade",
          preset,
          preset_name: base.name,
          group: base.group,
          settings,
          css_filter: buildCssFilter(settings),
          note: `Apply in the studio at ${STUDIO_URL}/color — select "${base.name}" from the dropdown, or use the CSS filter string above in any editor.`,
        });
      }

      // ── get_output_history ───────────────────────────────────────────────────
      case "get_output_history": {
        const { limit = 10, section = "all" } = args;
        const qs = section !== "all" ? `?section=${encodeURIComponent(String(section))}` : "";
        const res = await fetch(`${STUDIO_URL}/api/supabase/history${qs}`, {
          headers: { "Cache-Control": "no-cache" },
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`History endpoint returned ${res.status}: ${text.slice(0, 200)}`);
        const data = JSON.parse(text);
        const items = (Array.isArray(data) ? data : data.data || []).slice(0, Number(limit));

        return ok({
          success: true,
          tool: "get_output_history",
          count: items.length,
          section: section === "all" ? "all sections" : section,
          items,
          studio_url: `${STUDIO_URL}/history`,
        });
      }

      default:
        return err(`Unknown tool: ${name}`);
    }
  } catch (e) {
    return err(e.message);
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[Golden Soul MCP] Server running — ready for Claude Desktop");
}

main().catch((e) => {
  console.error("[Golden Soul MCP] Fatal error:", e);
  process.exit(1);
});
