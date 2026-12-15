import React from "react";
const paths = {
  mouse: "M7 10V7a5 5 0 0 1 10 0v7a5 5 0 0 1-10 0z M12 2v6",
  cross: "M6 6l12 12 M18 6L6 18",
  guide: "M2 5l6-2 8 2 6-2v16l-6 2-8-2-6 2z M8 3v16 M16 5v16",
  store:
    "M3 10v11h18V10 M2 9l2-6h16l2 6 Q20 14 17 10 Q14 14 12 10 Q9 14 7 10 Q4 14 2 9 M9 21v-6h6v6",
  cart: "M2 4h3l3 12h11l3-9H6 M10 20h.01 M18 20h.01",
  help: "M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20 M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3 M12 17h.01",
  cube: "M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13z M12 12a3 3 0 1 0 0-6 3 3 0 1 0 0 6",
  expand: "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
  leaf: "M4 20C1 8 9 3 21 3c0 12-5 19-15 15 M4 20l11-11",
  bread: "M5 17C-1 13 6 5 14 4c6-1 11 3 6 9S9 21 5 17z M9 7l2 4 M14 5l2 4",
  milk: "M8 2h8v4l2 4v12H6V10l2-4z M8 6h8 M6 12h12",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  arrow: "M3 12h17 M14 6l6 6-6 6",
  basket: "M3 10h18l-2 10H5z M7 10l5-7 5 7 M9 13v4 M15 13v4",
};
export function Icon({ n }) {
  return (
    <i aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={paths[n]} />
      </svg>
    </i>
  );
}
