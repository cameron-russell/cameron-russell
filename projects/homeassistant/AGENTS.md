# Home Assistant project notes

Keep important setup decisions, troubleshooting findings, and verification results here as work progresses. Store only credential references, never token values.

## Dashboard change workflow

1. Inspect the current saved dashboard, relevant sensor states/units, and installed card resources before choosing an implementation. Reuse installed components where suitable. The dryer source, tests, and export command are in [Cleaning dashboard](#cleaning-dashboard-tumble-dryer-progress-card---2026-11-04).
2. Implement and test the local card source. Use unit tests and browser-local fixture states for lifecycle cases; do not operate appliances or write live sensor states merely to test a display.
3. Deploy only when the user requested a live dashboard change. Editing or committing the local source does not update Home Assistant. Retain the original dashboard snapshot, compare it with a fresh read immediately before saving, and abort/re-read if it changed. Patch only the intended card, preserving other cards, views, and settings.
4. Re-read the saved configuration and compare it with the intended update. Check the actual browser rendering, sensor-driven updates, and desktop/phone layouts. A successful save response or a passing unit test alone does not verify the deployed card. Use `agent-browser` for UI work and manual browser sign-in.
5. Report whether work is local-only or deployed, which checks passed, and any remaining limitations. Update the project notes with the verified outcome.

For access failures, use [MCP setup](#devin-mcp-setup---2026-11-04) and [macOS local-network troubleshooting](#resolved-macos-local-network-access) below. A working browser or curl request does not prove that an existing agent process has the same network access.

## Devin MCP setup - 2026-11-04

- Server name: `homeassistant`.
- Endpoint: `http://homeassistant.local:8123/api/mcp`; it resolves to `192.168.0.3`. Direct-IP endpoint: `http://192.168.0.3:8123/api/mcp`. Include `http://`, not `http:` alone.
- Transport: Streamable HTTP (`http`), not legacy SSE.
- Authentication: use the existing long-lived access token in `HOMEASSISTANT_TOKEN` as a Bearer token. The owner reports that this server does not support OAuth; `devin mcp login homeassistant` did not work. Use token authentication for this setup rather than retrying OAuth.
- Run Devin locally on a machine that can reach Home Assistant. A cloud session needs separate network access; it cannot assume access to this `.local` address.
- HTTP sends the token without transport encryption. Use only on a trusted network, or use HTTPS when available.

### Token configuration

Merge this into the existing Devin MCP configuration, preserving other servers and settings:

```json
{
  "mcpServers": {
    "homeassistant": {
      "url": "http://192.168.0.3:8123/api/mcp",
      "transport": "http",
      "headers": {
        "Authorization": "Bearer ${env:HOMEASSISTANT_TOKEN}"
      }
    }
  }
}
```

`${env:HOMEASSISTANT_TOKEN}` is an environment-variable reference, not a token value. The installed CLI checked during setup (`2026.5.6-10`) reports user-scoped configuration at `~/.config/devin/config.json`. Newer documentation describes a separate `~/.config/devin/mcp_config.json`; check the installed version before choosing a file. Keep actual configuration outside this project note.

For a new session, with the token already assigned in the launching shell, export it before starting Devin:

```bash
export HOMEASSISTANT_TOKEN
devin
```

If the running session already inherited the token, no logout or restart is needed just to make the variable available. An already-running process will not receive later shell environment changes. Changes to MCP configuration may still require reconnecting or starting a new session. Token authentication does not require `devin mcp login`.

### Applied configuration and verification

- Found and fixed: the effective `homeassistant` entry in `~/.config/devin/config.json` had only a URL and transport, with no Authorization header. With the owner's approval, updated it to the IP endpoint and environment-based Bearer header shown above.
- Confirmed: `HOMEASSISTANT_TOKEN` is present in the session's shell environment. A fresh `devin mcp get homeassistant` expands the reference to the expected Bearer token. Check output only through a redacting or boolean-only filter: this command can print the resolved secret.
- Confirmed: `homeassistant.local` resolves to `192.168.0.3`, and macOS reports a route through `en0`.
- Confirmed through `/usr/bin/curl`: MCP `initialize` returned HTTP 200, `notifications/initialized` returned HTTP 202, and `tools/list` returned HTTP 200 with 22 tools. The token was passed through stdin, not printed or included in command-line arguments. No tools were executed and no devices were changed.
- Confirmed after the owner restarted Herdr: built-in Devin MCP discovery succeeded with 22 tools. A read-only `llm__GetDateTime` call returned the server's date and time on 2026-11-04 at 17:42:31 GMT. No device-changing tools were called. The integrated connection is now working.

### Resolved: macOS local-network access

- Before the restart, built-in discovery failed in both the original Devin session and a fresh `devin -p` process launched beneath the same Herdr server. The fresh process's log showed a TCP failure before authentication: `Os { code: 65, kind: HostUnreachable, message: "No route to host" }`. Python connections failed too, while curl and the browser worked.
- A Python TCP test in a fresh WezTerm shell outside the existing Herdr session printed `TCP OK`; the same test inside the old session still failed. Restarting only a child Devin process did not resolve the affected process context.
- At the failures on 2026-11-04 at 17:18:29 and 17:18:34, macOS `UserEventAgent` logged `Got local network blocked notification` with `bundle_id: (null)`, followed by `LocalNetwork: did not find bundle ID`. The owner reported WezTerm missing from the Local Network privacy list despite an earlier approval prompt.
- The blocked notification attributed responsibility to a process that had exited. The affected session ran under a detached Herdr 0.9.5 server started on 2026-10-30. A stale or unresolved responsible-process identity remains the likely underlying mechanism; a specific WezTerm or Herdr defect was not established.
- Verified resolution: the owner ran `herdr server stop` and relaunched Herdr in a new window. Their `secrets.zsh` already exports `HOMEASSISTANT_TOKEN`, so no additional token setup or OAuth login was needed. Built-in MCP discovery and a read-only tool call then succeeded.
- If this recurs, compare a fresh external shell with the affected Herdr session before restarting. A new pane or reattachment uses the existing server; a distinct named session can test a fresh server without stopping existing work. Stopping a server terminates its pane processes, so save work, finish jobs, and obtain explicit confirmation before doing it on the owner's behalf.
- This verifies the current Devin connection, not every other application. Cursor desktop has a separate app identity and MCP configuration and may need its own Local Network permission.
- No macOS permissions were reset, no privacy databases were edited, and no network filters were disabled.
- Relevant diagnostics: Devin logs are under `~/.local/share/devin/cli/logs/`; use targeted error searches and avoid trace logging that can capture credentials. Apple documents that macOS uses the responsible app's identity for local-network prompts and Settings entries.

## Cleaning dashboard: tumble dryer progress card - 2026-11-04

- Deployed to Home > Cleaning: `http://192.168.0.3:8123/dashboard-home/cleaning`. The storage dashboard's `url_path` is `dashboard-home`, and the view's `path` is `cleaning`.
- Replaced only the dryer placeholder (`custom:mushroom-template-card`, primary `Hello, {{user}}`, secondary `How are you?`). Preserved all other dashboard views and settings. The card uses the already-installed `custom:button-card` and the view's Fluvy theme; no new integrations, helpers, automations, or frontend dependencies were installed.
- Source of truth for the card configuration and display logic: `tumble-dryer-card.mjs`. Its default export is the JSON-compatible Lovelace card object. `dryerCycle` is embedded as a JavaScript template when serialized, so the local file is not a browser runtime dependency.
- Run dependency-free tests from the repository root: `node --test projects/homeassistant/tumble-dryer-card.test.mjs`. Syntax checks: `node --check projects/homeassistant/tumble-dryer-card.mjs` and `node --check projects/homeassistant/tumble-dryer-card.test.mjs`.
- Export the card object for the dashboard editor with `node --input-type=module -e 'import card from "./projects/homeassistant/tumble-dryer-card.mjs"; console.log(JSON.stringify(card, null, 2))'` from the repository root. JSON is accepted as YAML in the card's code editor.
- Sensor inputs: `sensor.tumble_dryer`, `sensor.tumble_dryer_elapsed_time`, `sensor.tumble_dryer_remaining_time`, `sensor.tumble_dryer_programme`, `sensor.tumble_dryer_programme_phase`, `sensor.tumble_dryer_start`, `sensor.tumble_dryer_finish`, `sensor.tumble_dryer_start_in`, and `binary_sensor.tumble_dryer_problem`. Elapsed/remaining values are minutes; start delay is hours; start/finish are timestamps.
- Estimated progress is `100 * elapsed / (elapsed + remaining)`, rounded and capped at 99% while active. The dryer can revise its remaining-time estimate, so progress can move backwards. Only explicit completion or a running cycle's anti-crease/finished phase displays 100%. No wall-clock extrapolation is used while paused.
- The card shows remaining time, programme/phase, progress, elapsed time, and localized start/estimated-finish times. Completion changes it to a green "Ready to unload" display. Idle/off, offline, interrupted, scheduled, fault, and missing-data states avoid misleading stale progress. Paused cycles suppress the finish estimate. Tap opens more-info; hold and double-tap do nothing. No appliance-control calls are configured.
- Verification: 15 Node tests pass. Browser-local fixture tests checked running, remaining-time updates, paused, complete, idle, offline, and missing-time states without changing backend sensor states. Desktop and 390px phone layouts were checked; the phone card had no horizontal overflow. The actual cycle completed during verification and the live card updated to 100% / "Ready to unload". Tapping the card opened the dryer more-info dialog.
- The MCP Assist API did not expose the dryer entities. Authenticated REST `/api/states` and WebSocket `lovelace/config` were used for inspection; the dashboard was saved through the signed-in browser's `hass.callWS` with `lovelace/config/save`.

### References

- [Devin MCP configuration](https://docs.devin.ai/cli/extensibility/mcp/configuration.md)
- [Home Assistant MCP server integration](https://www.home-assistant.io/integrations/mcp_server/)
- [Apple TN3179: Understanding local network privacy](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)
