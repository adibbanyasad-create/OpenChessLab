# Configuration and Engines

## Server Environment

`HOST` defaults to `127.0.0.1`. `PORT` defaults to `3001` and must be an integer from 1 to 65535.

`ALLOWED_HOSTS` defaults to `localhost,127.0.0.1,[::1]`. List exact browser-facing hostnames, without ports or schemes. A leading dot permits subdomains; `.e2b.app` is supported for a private preview. Do not allow an untrusted domain wildcard.

`OPENCHESSLAB_API_TOKEN` is optional for local use and must contain 24-512 visible ASCII characters without spaces when set. All API endpoints except health require the token. Enter it in the interface's Connection settings; it stays in session storage, not persistent local storage. Generate it with a cryptographically secure tool. Use TLS outside loopback.

`OPENCHESSLAB_ALLOW_UNAUTHENTICATED_REMOTE=1` acknowledges that the server will listen on a non-loopback `HOST` without `OPENCHESSLAB_API_TOKEN`. Without this acknowledgement or a token, startup fails with a message. The variable is an explicit opt-in; leave it unset unless the network is controlled by you.

`POLYGLOT_BOOK` is an optional absolute path to a Polyglot `.bin` opening book. The file must exist at startup. Book moves appear in `GET /api/book` and can start match games when `useBook` is set. Books are read-only and never sent to the browser in full.

`SYZYGY_PATH` is an optional absolute path to a directory of Syzygy tablebase files. It is sent as `SyzygyPath` only to engines that advertise that option; other engines produce a warning and do not use tablebases. The directory must exist at startup. Tablebase files are local only; the server makes no network requests for them. Check the licence of the files you install.

`ENGINES_CONFIG` points to a JSON registry loaded at startup. Environment files are not automatically read.

`FRAME_ANCESTORS` defaults to `'self'`, preventing third-party iframe embedding. For a trusted Arena preview, an operator can explicitly set it to `'self' https://arena.ai https://*.arena.ai`. Only CSP self/none keywords and HTTPS origins are accepted. Keep the restrictive default for standalone deployments.

## The Built-in Engines

**Stockfish 19 Lite** runs the multi-threaded Lite WASM build shipped by `stockfish@19.0.1`. A small neural network reduces startup and memory cost. This is the initial engine choice.

**Stockfish 19** runs the full-network multi-threaded WASM build from the same pinned package. It has a larger network and higher startup/memory cost. Lite is weaker; the two should not be represented as equivalent builds.

The server launches each via Node as a separate process and exchanges UCI lines through stdin/stdout. Browser cross-origin isolation is not required because engine WebAssembly executes on the server. The engines' GPL licensing is separate from the application's MIT licensing.

## Add a UCI Engine

Use `engines.example.json` as a starting point:

```json
[
  {
    "id": "my-engine",
    "name": "My experimental engine",
    "description": "Locally built UCI engine",
    "command": "/absolute/path/to/my-engine",
    "args": []
  }
]
```

Only an administrator with server filesystem access can edit this file. Browser requests select an ID; they never supply commands, paths, arguments, or raw UCI. Command paths must be absolute. On Windows, JSON backslashes must be escaped, so `C:\Engines\my-engine.exe` becomes `C:\\Engines\\my-engine.exe`. An engine ID is a lowercase alphanumeric/hyphen string, at most 64 characters; IDs must be unique and cannot replace built-in IDs.

The Engine arena's **Connect another UCI engine** button opens a guided dialog that validates the display name and absolute path, generates the registry JSON, and explains where to save it. That dialog never uploads or executes files; it only helps a trusted local operator write correct server configuration. Browser-based `.exe` upload-and-execution is intentionally not supported because it would be remote-code-execution by design.

The registry allows at most eight additional engines. The executable must understand `uci`, `isready`, `ucinewgame`, `position fen`, `go depth ... movetime ...`, and `quit`, and return standard scored principal variations plus a legal `bestmove`. Optional statistics can arrive in separate `info` messages and are null when unreported. Numeric fields must be valid, bounded decimal integers. An engine omitting `Threads`, `Hash`, or `MultiPV` receives no corresponding setoption command, and the result records the missing option. Reported numeric ranges are respected rather than silently clamped.

## Engine Options and Hardware Guidance

`GET /api/engines/:id/options` starts the selected engine briefly, reads its advertised UCI options, then shuts it down. Returned option types are `spin`, `check`, `combo`, `string`, and `button`, with advertised defaults, ranges, and choices. Executable paths and arguments are never returned. This endpoint is rate-limited because every call starts a real engine process.

Analysis, review, and benchmark requests accept an optional `options` object with at most 32 entries. Only advertised non-core options are sent:

- `spin` values must be integers within the engine's advertised range.
- `check` values must be booleans.
- `combo` values must exactly match an advertised choice.
- `string` values must be one line of at most 256 characters.
- `button` options cannot be assigned.
- Unknown options are ignored with a warning, not executed.

Core Threads/Hash/MultiPV remain separate validated settings and cannot be overridden through this object.

`GET /api/hardware/recommendations` reads logical CPU count and installed RAM from the server and suggests conservative starting Threads/Hash values within application limits. It reserves one CPU for the interface and operating system and keeps hash near or below one-eighth of detected RAM. These are transparent starting points with written reasons, not measured optimal settings and not a performance guarantee. The analysis panel can apply them with one click; every applied value remains editable and is validated again before use.

```bash
ENGINES_CONFIG=/absolute/path/to/engines.local.json npm start
```

Engines are trusted local programs. A UCI subprocess is not sandboxed: it runs with the server's OS permissions. Do not configure executables from unknown sources or expose engine upload/installation endpoints.

`examples/engines.ethereal.json` shows an optional second engine family, using the path from Debian's `ethereal-chess` package. Install and verify the executable yourself before selecting that registry; the binary is not included in OpenChessLab. Native Ethereal 12.00 interoperability was checked separately in the verification environment, in addition to the two bundled Stockfish WASM builds.

## Resource Boundaries

- Interactive depth: 1-24; review API depth: 1-14; UI review depth: at most 10.
- Threads: 1-4; hash: 16-512 MB; MultiPV: 1-5.
- Interactive search: 8 seconds; review search: 1.5 seconds per position; benchmark search: 10 seconds per position. Engines also have a hard response deadline.
- Any job: at most 5 minutes including engine startup and cleanup.
- Two analysis/review jobs at once; benchmark jobs require exclusive use and execute engines and positions sequentially. Busy requests return 409 or 429 instead of accumulating an unbounded queue.
- At most 8 positions and 4 distinct engines per benchmark request.
- PGN: 256,000 UTF-8 bytes; 400 half-moves imported; 200 half-moves reviewed.
- FEN half-move/full-move counters: integers no greater than 1,000,000. Valid extra printable spacing is canonicalized before searching.
- Browser benchmark history: at most 20 runs and 1 MB, structurally validated before use. No server-side persistent database is implied.
- At most 100 finished/running job records; finished records are pruned lazily after 30 minutes and older finished jobs can be evicted earlier at capacity.
- Request body: 300,000 bytes; default request rate: 300/minute per connecting IP; costly job routes: 30/minute per route and IP.

Memory caps apply to requested hash, not the whole engine process. Use OS/container resource controls if you need strict CPU or RAM quotas. Proxy clients share a rate-limit identity because untrusted forwarded IP headers are not accepted.
