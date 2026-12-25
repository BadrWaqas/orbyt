/**
 * Stands in for the three packages jsPDF loads to turn a web page or an SVG into a PDF
 * (html2canvas, dompurify, canvg). The site report draws with jsPDF's own commands and never asks
 * for them, so vite.config.ts points them here and 390 KB of files nobody opens stay out of the
 * build.
 */
export default function notInstalled(): never {
  throw new Error("this jsPDF add-on is left out of the build, see vite.config.ts");
}
