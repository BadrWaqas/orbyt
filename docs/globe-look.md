# The Earth from orbit

- **Picture:** Natural Earth I with shaded relief and water (public domain), recoloured dark for the night side, with NASA Black Marble city lights painted in. One self-hosted picture replaces the old night tiles.
- **Day side:** `web/src/globe/daylight.ts` lays the same Earth by day over the lower right, lit by a sun fixed to the screen. One draw call. It fades out between zoom 2.6 and 3.8, so it costs nothing close in.
- **Edge:** the outline turns into the colour of the air, and `globe/limb.ts` draws the glow behind it.
- **Drifting plumes:** the open facility's daily satellite picture slides along that day's measured wind. The picture and the wind are data, the motion between days is illustrative, and the legend says so. The drift rests during flights and under reduced motion.
- **Not measured:** frame rate on a real phone or graphics card.
