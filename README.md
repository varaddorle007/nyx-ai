# NYX Desktop

NYX is an open-source desktop client for coding and chat, based on OpenCode 2.0.32 with selected upstream fixes. It includes project sessions, file review, a terminal, tool support and local model management.

## Local models

Open **Manage Models → Local LLMs** in the model picker or **Settings → Models → Local LLMs**.

* Start [Ollama](https://ollama.com/download) on port 11434 or [LM Studio](https://lmstudio.ai/download) with its local server on port 1234. Use a catalog ID such as `qwen3:0.6b` in Ollama to download a model. Check available disk space first. LM Studio manages its own download jobs.
* A local vLLM server is detected on port 8000. For other OpenAI-compatible servers, save a loopback address like `http://127.0.0.1:8080/v1`. The server must support `GET /v1/models` and chat completions. One custom endpoint is saved at a time. Use Remove to disconnect it.
* Open the chat picker after discovery (up to 30 seconds). Tool calling depends on the model and server. Local requests go to the selected server without using a NYX key. A locally running gateway may itself use a cloud service.

## Building on Windows, macOS and Linux

Install Git, Node 24, and Bun 1.4.2. Mac builds also require Xcode command line tools and Swift. Use a short checkout path on Windows with Git long paths enabled. From the repository root run:

```sh
bun install --frozen-lockfile
bun run script/nyx-desktop.ts
```

The script makes a native build in `packages/desktop/dist`. The Windows x64 target is an NSIS installer, macOS is a ZIP and Linux is an AppImage. Windows builds are unsigned. Mac builds use an ad hoc signature and are not notarized. Review the source before using them. The CLI uses the local storage channel to preserve existing NYX sessions. macOS includes a native dictation helper. Speech input on other platforms depends on runtime support.

## Hosted features

This repository contains the desktop client and its local backend. No hosted service, user data, keys or credits are bundled. Set `NYX_SITE_API_BASE_URL` before launching to use a compatible NYX backend over HTTPS. The local development default is `http://localhost:3000`. Hosted chat, account balance and media generation require a configured service, user credentials and available provider quota. Never enter credentials into an untrusted service.

## Development

The build runs a smoke test of the bundled CLI using temporary settings and a loopback model server. For shell integration tests, use Bash 5 or newer on macOS.

Run `bun run typecheck` from the app, core or desktop package. Run `bun run test:unit` from packages/app or `bun run test` from packages/desktop. Run provider tests from packages/core with `bun test test/plugin/provider-nyx-local.test.ts test/plugin/provider-ollama.test.ts test/plugin/provider-lmstudio.test.ts test/plugin/provider-nyx-site.test.ts`.

## License

MIT. Based on [OpenCode](https://github.com/anomalyco/opencode). See [LICENSE](LICENSE) for the original notice. Third-party marks, model weights and services are subject to their respective terms.
