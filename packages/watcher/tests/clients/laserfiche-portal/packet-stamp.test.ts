import { describe, expect, it } from "vitest";

import { packetStampItem } from "../../../src/clients/laserfiche-portal/packet-stamp.js";

describe("packetStampItem", () => {
  it("reads the item a first page is stamped as, without its leading zeros", () => {
    expect(packetStampItem("03/03/20 Page 1 Item #2 CITY OF DANA POINT CITY COUNCIL REGULAR MEETING TUESDAY FEBRUARY 18, 2020")).toBe("2");
    expect(packetStampItem("11/16/21 Page 1 Item #02 CITY OF DANA POINT CITY COUNCIL REGULAR MEETING TUESDAY NOVEMBER 2, 2021")).toBe("2");
    expect(packetStampItem("06/20/23 Page1 Item #2 CITY OF DANA POINT CITY COUNCIL SPECIAL MEETING TUESDAY MAY 30, 2023")).toBe("2");
    expect(packetStampItem("05/05/2020 Page 1 Item #2 CITY OF DANA POINT CITY COUNCIL REGULAR MEETING TUESDAY APRIL 21, 2020")).toBe("2");
    expect(packetStampItem("12/7/21 Page 1 Item #02 MINUTES Location: City Council Chamber, 33282 Golden Lantern")).toBe("2");
  });

  it("reads no stamp off a later page or a page that opens on its heading", () => {
    expect(packetStampItem("03/03/20 City of Dana Point Page: 2 Item #2 February 18, 2020 City Council Regular Meeting Minutes")).toBeNull();
    expect(packetStampItem("CITY OF DANA POINT CITY COUNCIL REGULAR MEETING TUESDAY NOVEMBER 16, 2021 5:00 P.M. 1989 MINUTES")).toBeNull();
  });
});
