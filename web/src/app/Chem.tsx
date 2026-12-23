/** Text with NOx and NO2 set as they should be, with a subscript. */
export function Chem({ text }: { text: string }) {
  return text.split(/(NOx|NO2)/).map((part, i) =>
    part === "NOx" || part === "NO2" ? (
      <span key={i}>
        NO<sub>{part.slice(2)}</sub>
      </span>
    ) : (
      part
    ),
  );
}
