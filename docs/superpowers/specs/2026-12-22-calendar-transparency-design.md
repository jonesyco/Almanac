# Calendar transparency: design

**Intent:** a slider in the options panel makes the calendar see-through so the
Windows desktop picture shows behind the year, without making it hard to read.

## Behaviour

- **Transparency** slider under Style, 0-100%, default 0 (today's look). Updates
  while dragging, and is remembered.
- Fades the page background in Glass, Paper and Heatmap, and Heatmap's filled
  day squares. Dates, event bars, the today panel and the day panel keep their
  current strength. Glass's today panel blurs the picture behind it.
- Follows the Windows picture position (Fill, Fit, Stretch, Tile, Center, Span)
  and lines up with the real desktop. Updates when the wallpaper changes.
- If the original picture can't be read (e.g. network drive offline), use the
  local copy Windows keeps. If neither can be read, the calendar stays solid.

## Non-goals

Animated wallpapers from other apps; fading text or event bars.

## Approaches

1. **Draw the wallpaper picture as the page's bottom layer (chosen).** Same look
   in wallpaper, edit and window mode. Still pictures only.
2. **A truly transparent window.** Would show animated wallpapers, but in edit
   mode other apps show through, and it is unproven as a child of the Windows 11
   desktop window.
3. **Fade everything, text included.** Shows more picture, but dates and events
   wash out.

## Left to the builder

How wallpaper changes are detected, and file layout.
