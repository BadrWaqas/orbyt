/** The /method page, in plain words. The full constants and their sources are in METHODS.md. */
export const METHOD_STEPS = [
  {
    title: "Collect the clear, windy days",
    text: "The Sentinel-5P satellite passes over each source about once a day, around 13:30 local solar time. We keep the passes where the sky is clear and the wind is at least 2 metres a second, so the plume has a clear direction.",
  },
  {
    title: "Turn every day to face the same way",
    text: "Each day's image is rotated so the wind blows from left to right, and distance from the source becomes travel time downwind. Every day then shares one clock.",
  },
  {
    title: "Average the days",
    text: "Averaging cancels the noise. What is left is one curve: it rises at the source and fades downwind as the NO2 breaks down.",
  },
  {
    title: "Fit the curve",
    text: "A standard curve (an exponentially modified Gaussian) is fitted to it. Its height gives the emission rate. Its decay gives the lifetime of NO2 in the plume, a check that the shape is physical.",
  },
  {
    title: "Convert and add the uncertainty",
    text: "NO2 is converted to NOx and corrected for the satellite reading low near point sources, with constants from the published literature. The days are then resampled 200 times to get an interval. A systematic uncertainty of 40% (one standard deviation, so about 2.2 times either way at 95%), set from a test at US power plants, is added before any verdict.",
  },
] as const;
