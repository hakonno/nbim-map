import { expect, it } from "vitest";
import releases from "../data/releases.json";
import vercel from "../vercel.json";

it("caches hashed snapshots for good and lets other files revalidate", () => {
  const [rule] = vercel.headers;
  expect(rule.headers[0].value).toBe("public, max-age=31536000, immutable");
  // This source is also a plain regular expression.
  const cached = new RegExp(`^${rule.source}$`);
  for (const { file } of releases) expect(file).toMatch(cached);
  for (const path of [
    "/",
    "/properties",
    "/search.json",
    "/portfolio.csv",
    "/holdings/history.json",
  ])
    expect(path).not.toMatch(cached);
});

it("lets browsers keep the world tiles for 30 days", () => {
  const rule = vercel.headers.find(({ source }) =>
    source.startsWith("/world/"),
  );
  expect(rule?.headers).toEqual([
    { key: "Cache-Control", value: "public, max-age=2592000" },
  ]);
  const cached = new RegExp(`^${rule?.source}$`);
  expect("/world/0/0/0.pbf").toMatch(cached);
  expect("/world/3/7/7.pbf").toMatch(cached);
  for (const path of ["/", "/search.json", "/world.svg"])
    expect(path).not.toMatch(cached);
});
