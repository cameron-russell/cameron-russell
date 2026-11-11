# Agent guide

This is a personal collection of scripts, configuration, and project notes, not a single application. The root `README.md` is the GitHub profile presentation; keep agent workflow guidance here rather than replacing it.

## Where to start

- **Home Assistant, MCP, dashboard cards, or local-network troubleshooting:** read [projects/homeassistant/AGENTS.md](projects/homeassistant/AGENTS.md) before investigating or changing anything. It contains the live-system workflow, card source/test locations, verification commands, token setup, and the Herdr/macOS access fix.
- **Homelab / OMV `mdadm` RAID 1 & Proxmox JBOD recovery:** see [projects/omv-raid1-recovery.md](projects/omv-raid1-recovery.md) for degraded array diagnosis, pending sector repair with `dd`, and Proxmox passthrough quirks.
- **GitHub project migration:** inspect `python/github-project-migration/` and the particular script's arguments before running it. This is separate from the Home Assistant project.
- **Other utilities:** `shell-scripts/` contains shell automation, `ahk/` contains AutoHotkey scripts, and `gpg/` and `other/` contain reference notes. Root files such as `macos.sh` and `userChrome.css` are standalone customizations.

## Working conventions

- Use the nearest project's instructions and verification commands. There is no repository-wide build or test runner; avoid introducing a root dependency setup for one standalone project.
- Inspect scripts before executing them as a check. They can affect the host or external systems: for example, `macos.sh` loops, changes desktop wallpaper, and removes image files. Prefer syntax checks and isolated tests unless the user requests the live operation.
- Keep new durable lessons in the relevant project's `AGENTS.md`; use this root guide to route agents there. Distinguish verified results from hypotheses, and update resolved issues instead of leaving stale blockers.
