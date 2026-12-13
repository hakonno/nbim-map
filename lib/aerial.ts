// Limit requests to areas around the portfolio where the official WMTS
// has been checked. These rectangles are request limits, not country borders.
type Aerial = {
  label: string;
  bounds: [number, number, number, number];
  tile: string;
  attribution: string;
  maxzoom?: number;
};

const by =
  '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';
const sources: Aerial[] = [
  {
    label: "USGS",
    bounds: [-125, 24, -66, 49.5],
    tile: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
    attribution:
      '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USDA, USGS The National Map: Orthoimagery</a>',
    maxzoom: 16,
  },
  {
    label: "Rome · 2023",
    bounds: [12.2, 41.7, 12.85, 42.1],
    tile: "https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2023/ImageServer/WMTS/tile/1.0.0/AgEA_Ortofoto_AgEA_2023/default/GoogleMapsCompatible/{z}/{y}/{x}",
    attribution:
      '<a href="https://geoportale.agea.gov.it/">© AGEA – Agenzia per le Erogazioni in Agricoltura, Ortofoto 2023</a> · ' +
      by,
  },
  {
    label: "GSI · Tokyo",
    bounds: [139.45, 35.49, 139.97, 35.9],
    tile: "https://cyberjapandata.gsi.go.jp/xyz/ort/{z}/{x}/{y}.jpg",
    attribution:
      '<a href="https://maps.gsi.go.jp/development/index.html">Geospatial Information Authority of Japan (GSI Tiles)</a>',
  },
  {
    label: "IGN France",
    bounds: [-4.9, 42.8, 5.7, 50.7],
    tile: "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg",
    attribution:
      '<a href="https://geoservices.ign.fr/bdortho">BD ORTHO® © IGN France</a> · <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/">Licence Ouverte 2.0</a>',
  },
  {
    label: "PNOA Spain",
    bounds: [-9.3, 36, 3.3, 42.6],
    tile: "https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg",
    attribution:
      '<a href="https://pnoa.ign.es/">PNOA Máxima Actualidad © Instituto Geográfico Nacional de España</a> · ' +
      by,
  },
  {
    label: "PDOK Netherlands",
    bounds: [3.5, 51.02, 6.9, 53.5],
    tile: "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg",
    attribution:
      '<a href="https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-">Samenwerkingsverband Beeldmateriaal</a> · ' +
      by,
  },
];

export function aerialAt(lng: number, lat: number) {
  return sources.find(
    ({ bounds: [west, south, east, north] }) =>
      lng >= west && lng <= east && lat >= south && lat <= north,
  );
}
