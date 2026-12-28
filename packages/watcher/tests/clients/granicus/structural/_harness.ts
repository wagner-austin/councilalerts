export const SAMPLE_PUBLISHER_HTML: string = `
<html>
<body>
<table>
    <tr>
        <td headers="Name">City Council Regular Meeting</td>
        <td>January 14, 2026</td>
        <td>
            <a href="//irvine.granicus.com/AgendaViewer.php?view_id=68&clip_id=100&event_id=evt-1">
                Agenda
            </a>
            <a href="//irvine.granicus.com/MinutesViewer.php?view_id=68&clip_id=100">
                Minutes
            </a>
        </td>
    </tr>
    <tr>
        <td headers="Name">City Council Special Meeting</td>
        <td>Jan 7, 2026</td>
        <td>
            <a href="/AgendaViewer.php?view_id=68&event_id=evt-2">Agenda</a>
        </td>
    </tr>
    <tr>
        <td headers="Name">Great Park Board Regular Meeting</td>
        <td>December 10, 2025</td>
        <td>
            <a href="https://irvine.granicus.com/AgendaViewer.php?view_id=74&clip_id=99&event_id=evt-3">
                Agenda
            </a>
        </td>
    </tr>
</table>
</body>
</html>
`;

export const DUPLICATE_HTML: string = `
<html><body><table>
    <tr>
        <td>January 14, 2026</td>
        <td>
            Meeting A
            <a href="/AgendaViewer.php?event_id=evt-dup">Agenda</a>
        </td>
    </tr>
    <tr>
        <td>January 14, 2026</td>
        <td>
            Meeting B (duplicate)
            <a href="/AgendaViewer.php?event_id=evt-dup">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;

export const NO_DATE_HTML: string = `
<html><body><table>
    <tr>
        <td>No date here</td>
        <td>
            <a href="/AgendaViewer.php?event_id=evt-nodate">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;

export const EMPTY_PUBLISHER_HTML: string = "<html><body><p>No meetings</p></body></html>";

export const CANCELED_HTML: string = `
<html><body><table>
    <tr>
        <td headers="Name">City Council Meeting - Cancelled</td>
        <td>March 5, 2026</td>
        <td>
            <a href="/AgendaViewer.php?event_id=evt-cancel">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;

export const LONG_NAME_HTML: string =
  "<html><body><table><tr>" +
  '<td headers="Name">' +
  "X".repeat(200) +
  " - CANCELED</td>" +
  "<td>January 1, 2026</td>" +
  '<td><a href="/AgendaViewer.php?event_id=evt-long">Agenda</a></td>' +
  "</tr></table></body></html>";

export const NO_PARENT_ROW_HTML: string = `
<html><body>
<div>
    <a href="/AgendaViewer.php?event_id=evt-norow">Agenda</a>
    <p>February 20, 2026 Meeting without table row</p>
</div>
</body></html>
`;

export const NO_EVENT_ID_HTML: string = `
<html><body><table>
    <tr>
        <td>March 10, 2026</td>
        <td headers="Name">Meeting Without Event ID</td>
        <td>
            <a href="/AgendaViewer.php?view_id=68">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;

export const LINK_WITHOUT_HREF_PUBLISHER_HTML: string = `
<html><body><table>
    <tr>
        <td>April 1, 2026</td>
        <td>
            Meeting With Broken Link
            <a>AgendaViewer link without href</a>
            <a href="/AgendaViewer.php?event_id=evt-ok">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;

export function makeItemHtml(
  number: string,
  title: string,
  action?: string,
): string {
  const actionHtml = action !== undefined
    ? `<br/><br/><strong>ACTION:</strong> <br/> <p>${action}<p>`
    : "";
  return (
    `<table><tbody><tr>` +
    `<td class="numberspace">${number}</td>` +
    `<td>${title}${actionHtml}</td>` +
    `</tr></tbody></table>`
  );
}

export function makeAttachmentHtml(number: string, metaId: string): string {
  return (
    `<blockquote dir="ltr">` +
    `<div><a href="https://irvine.granicus.com/MetaViewer.php` +
    `?view_id=&event_id=123&meta_id=${metaId}">${number}</a></div>` +
    `</blockquote>`
  );
}

export function makeSectionHtml(title: string): string {
  return `<div><strong>${title}</strong></div><br/>`;
}

export const SAMPLE_AGENDA_HTML: string =
  "<html><body>" +
  makeSectionHtml("CONSENT CALENDAR (ESTIMATED START: 4:45 P.M.)") +
  makeItemHtml("1.1", "MINUTES", "Approve the minutes of the meeting.") +
  makeAttachmentHtml("1.1", "181575") +
  makeItemHtml(
    "1.2",
    "WARRANT AND WIRE TRANSFER RESOLUTION",
    "Adopt - A RESOLUTION OF THE CITY COUNCIL",
  ) +
  makeAttachmentHtml("1.2", "181577") +
  makeItemHtml(
    "1.3",
    "FISCAL YEAR 2025-26 SECOND QUARTER BUDGET UPDATE",
    "1) Receive and file the Fiscal Year report.",
  ) +
  makeSectionHtml("PUBLIC HEARINGS (ESTIMATED START: 5:00 P.M.)") +
  makeItemHtml(
    "2.1",
    "CONSIDER ZONING AMENDMENT",
    "Consider a zoning amendment for the Great Park area.",
  ) +
  "</body></html>";

export const EMPTY_HTML: string = "<html><body><p>No agenda items</p></body></html>";

export const NO_BODY_HTML: string = "";

export const ITEM_NO_ACTION_HTML: string =
  "<html><body>" +
  makeItemHtml("3.1", "STATUS REPORT ON FACILITY MAINTENANCE") +
  "</body></html>";

export const ITEM_WITH_DASH_ACTION_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">4.1</td>` +
  "<td>RESOLUTION<br/><br/>" +
  "<strong>ACTION:</strong> <br/> <p>- Adopt the resolution.<p></td>" +
  "</tr></tbody></table>" +
  "</body></html>";

export const LINK_WITHOUT_HREF_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">5.1</td>` +
  "<td>ITEM WITH BROKEN LINK</td>" +
  "</tr></tbody></table>" +
  "<blockquote><div>" +
  "<a>MetaViewer link no href</a>" +
  '<a href="https://irvine.granicus.com/MetaViewer.php?meta_id=999">5.1</a>' +
  "</div></blockquote>" +
  "</body></html>";

export const NO_TITLE_CELL_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">6.1</td>` +
  "</tr></tbody></table>" +
  "</body></html>";

export const EMPTY_TITLE_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">7.1</td>` +
  "<td></td>" +
  "</tr></tbody></table>" +
  "</body></html>";

export const LONG_TITLE_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">8.1</td>` +
  "<td>" +
  "A".repeat(600) +
  "</td>" +
  "</tr></tbody></table>" +
  "</body></html>";

export const BAD_NUMBER_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">NOT A NUMBER</td>` +
  "<td>Some title</td>" +
  "</tr></tbody></table>" +
  "</body></html>";

export const NON_METAVIEWER_LINK_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">9.1</td>` +
  "<td>ITEM</td>" +
  "</tr></tbody></table>" +
  "<blockquote><div>" +
  '<a href="https://example.com/other.pdf">Other doc</a>' +
  "</div></blockquote>" +
  "</body></html>";

export const NO_TABLE_PARENT_HTML: string =
  "<html><body>" +
  `<td class="numberspace">10.1</td>` +
  "<td>ORPHAN</td>" +
  "</body></html>";

export const TEXT_NODE_BETWEEN_HTML: string =
  "<html><body>" +
  "<table><tbody><tr>" +
  `<td class="numberspace">11.1</td>` +
  "<td>TEXT NODE TEST</td>" +
  "</tr></tbody></table>" +
  "\n   some stray text   \n" +
  "<blockquote><div>" +
  '<a href="https://irvine.granicus.com/MetaViewer.php?meta_id=500">11.1</a>' +
  "</div></blockquote>" +
  "</body></html>";

export const STRONG_NON_SECTION_HTML: string =
  "<html><body>" +
  "<div><strong>Some Bold Text That Is Not A Section</strong></div>" +
  makeItemHtml("12.1", "AFTER NON-SECTION STRONG") +
  "</body></html>";

export const CLIP_ONLY_NO_EVENT_HTML: string = `
<html><body><table>
    <tr>
        <td>September 18, 2024</td>
        <td headers="Name">Commission Meeting (clip-only)</td>
        <td>
            <a href="/AgendaViewer.php?view_id=68&clip_id=999">Agenda</a>
        </td>
    </tr>
</table></body></html>
`;
