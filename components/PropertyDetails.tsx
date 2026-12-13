import { Facts, History } from "./History";
import { nameOf, period, type Holding, type Series } from "@/lib/atlas";
export function PropertyDetails({
  chosen,
  lastTitle,
  detailId,
  selectedDate,
  series,
  changeDate,
}: {
  chosen: Holding | undefined;
  lastTitle: string;
  detailId: string;
  selectedDate: string;
  series: Series | undefined;
  changeDate: (i: number) => void;
}) {
  return (
    <>
      <h1>{chosen ? nameOf(chosen) : lastTitle}</h1>
      {chosen ? (
        <Facts point={chosen} date={selectedDate} />
      ) : (
        <p role="status">
          Not listed on {period(selectedDate)}. Choose a reported date below to
          see the property on the map.
        </p>
      )}
      {series?.history[detailId] && (
        <History
          id={detailId}
          onDate={changeDate}
          dates={series.dates}
          values={series.history[detailId]}
          active={selectedDate}
        />
      )}
    </>
  );
}
