# Pi

```sh
cp ~/.pi/agent/settings.json pi
cp ~/.pi/agent/mcp.json pi
cp ~/.pi/agent/ui-panels.json pi
cp ~/.pi/agent/pi-atelier.json pi
cp ~/.config/nono/profiles/nono.json pi
```

```sh
cp pi/*.json ~/.pi/agent/
mkdir -p ~/.pi/agent/extensions && cp pi/*.ts ~/.pi/agent/extensions
mkdir -p ~/.agents/skills && cp -r skills/ ~/.agents/skills
mkdir -p ~/.config/nono/profiles && cp pi/nono.json ~/.config/nono/profiles
```
