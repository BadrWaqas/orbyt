import { CO2_NOTE } from "../data/register";

export const Nox = () => (
  <>
    NO<sub>x</sub>
  </>
);
export const Co2 = () => (
  <>
    CO<sub>2</sub>
  </>
);

/** Text with its chemical symbols set properly. */
export function Chem({ text }: { text: string }) {
  return (
    <>
      {text.split(/(NOx|CO2)/).map((part, i) =>
        part === "NOx" ? <Nox key={i} /> : part === "CO2" ? <Co2 key={i} /> : part,
      )}
    </>
  );
}

/** The sentence that goes with every CO2 figure. */
export const Co2Note = () => <Chem text={CO2_NOTE} />;
