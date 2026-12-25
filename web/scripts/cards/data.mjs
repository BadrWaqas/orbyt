// The published files the drawn share cards are made from.

import { readFile } from "node:fs/promises";

const read = async (file) => JSON.parse(await readFile(new URL(`../../public/data/v1/${file}`, import.meta.url), "utf8"));

export async function loadCardData() {
  const [index, towns, validation, { findings }] = await Promise.all(
    ["register/index.json", "places/towns.json", "pollution-hunter/validation.json", "pollution-hunter/findings.json"].map(read),
  );
  const { rows, columns, ...meta } = index;
  const sites = rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
  return { register: { ...meta, sites }, towns, validation, findings };
}
