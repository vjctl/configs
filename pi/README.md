# Pi

```sh
cp ~/.pi/agent/settings.json pi
cp ~/.pi/agent/mcp.json pi
cp ~/.pi/agent/pi-atelier.json pi
cp ~/.config/nono/profiles/nono.json pi
cp ~/.pi/agent/sol-pi.json pi
```

```sh
cp pi/*.json ~/.pi/agent/
mkdir -p ~/.pi/agent/extensions && cp -r pi/extensions/ ~/.pi/agent/extensions/
mkdir -p ~/.agents/skills && cp -r skills/ ~/.agents/skills
mkdir -p ~/.config/nono/profiles && cp pi/nono.json ~/.config/nono/profiles
```
