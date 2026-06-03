# Golden Soul Studio — MCP Server

Connects Claude directly to [Golden Soul Studio](https://golden-soul-studio.vercel.app) and WaveSpeed AI.
Once installed, Claude can generate images, videos, motion transfers, lip syncs, and retrieve output history from any conversation — no browser required.

---

## Setup

### 1. Get your WaveSpeed API key

1. Go to [wavespeed.ai](https://wavespeed.ai) → Sign in
2. Navigate to **Dashboard → API Keys**
3. Copy your key — it's the same key used in the Golden Soul Studio Vercel deployment (`WAVESPEED_API_KEY`)

### 2. Create your `.env` file

```bash
cd /Users/mrmac/golden-soul-mcp
cp .env.example .env
```

Open `.env` and paste your API key:

```
WAVESPEED_API_KEY=ws_live_xxxxxxxxxxxxxxxx
```

### 3. Install dependencies (already done if you ran npm install)

```bash
npm install
```

### 4. Test the server

```bash
node index.js
```

You should see: `[Golden Soul MCP] Server running — ready for Claude Desktop`
Press Ctrl+C to stop.

### 5. Add to Claude Desktop

The server is pre-configured in `~/Library/Application Support/Claude/claude_desktop_config.json`.
Restart Claude Desktop and look for **Golden Soul Studio** in the tools panel.

---

## Available Tools

| Tool | What it does | Wait time |
|---|---|---|
| `generate_image` | Text-to-image via WaveSpeed | ~15-30s |
| `generate_video` | Text-to-video or image-to-video | ~1-4 min |
| `motion_transfer` | Apply choreography/motion to Jeff's image | ~2-4 min |
| `lip_sync` | Sync Jeff's voice to a photo or video | ~1-3 min |
| `color_grade` | Get color preset settings (Golden Soul brand) | Instant |
| `get_output_history` | Retrieve past generated assets from Supabase | Instant |

---

## Example Claude prompts

**Generate a Jeff M Dixon album cover:**
> "Generate an image of Jeff M Dixon standing in golden hour light, wearing his signature black fedora and dark charcoal suit, cinematic 35mm film quality. Use the nano-banana-pro model at 2048px."

**Create a TikTok video:**
> "Generate a 9:16 video for TikTok — Jeff M Dixon performing on a rooftop at sunset, golden soul color grade, slow dolly push in camera move, 8 seconds."

**Animate a photo with his voice:**
> "Lip sync Jeff's photo at [url] to the audio at [url] using InfiniteTalk with expression intensity 70."

**Check what was created today:**
> "Get the last 20 outputs from the studio history, filtered to images only."

**Get color grade settings:**
> "Give me the Golden Soul color grade settings and CSS filter for my Premiere Pro project."

---

## Model Reference

### Image models
| Alias | WaveSpeed model |
|---|---|
| `nano-banana-pro` | `wavespeed-ai/flux-kontext-max/text-to-image` |
| `nano-banana-2` | `wavespeed-ai/flux-2-klein-9b/text-to-image` |
| `flux-dev` | `wavespeed-ai/flux-dev` |
| `flux-kontext-max` | `wavespeed-ai/flux-kontext-max/text-to-image` |
| `gpt-image-2` | `openai/gpt-image-2/text-to-image` |

### Video models (text-to-video)
| Alias | WaveSpeed model |
|---|---|
| `seedance-2.0` | `bytedance/seedance-2.0/text-to-video` |
| `seedance-2.0-fast` | `bytedance/seedance-2.0-fast/text-to-video` |

### Video models (image-to-video)
| Alias | WaveSpeed model |
|---|---|
| `kling-i2v` | `kwaivgi/kling-v3.0-std/image-to-video` |
| `wan-i2v` | `alibaba/wan-2.7/image-to-video` |
| `ltx-i2v` | `lightricks/ltx-video/image-to-video` |
| `seedance-i2v` | `bytedance/seedance-2.0/image-to-video` |

---

## Troubleshooting

**"WAVESPEED_API_KEY not set"** — Check that `.env` exists in `/Users/mrmac/golden-soul-mcp/` and contains your key.

**"WaveSpeed 401"** — Your API key is invalid or expired. Get a new one from wavespeed.ai.

**"Timed out after 8 minutes"** — WaveSpeed is under load. Retry, or try a faster model (`seedance-2.0-fast`, `ltx-i2v`).

**Tools not showing in Claude Desktop** — Restart Claude Desktop after editing the config. Check that Node.js path is correct with `which node`.
