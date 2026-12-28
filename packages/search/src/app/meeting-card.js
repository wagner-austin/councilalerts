import { escapeAttr, escapeHtml, formatCount, formatDate, isHttpUrl } from "./format.js";
import { dividerSpan } from "./links.js";

function meetingLink(url, label) {
    if (!isHttpUrl(url)) return "";
    return dividerSpan() + '<a class="meeting-link" href="' + escapeAttr(url) +
        '" target="_blank" rel="noopener">' + label + "&nbsp;&#8599;</a>";
}

export function meetingHeader(meeting) {
    return '<h2 class="meeting-title">' + escapeHtml(meeting.jurisdictionLabel) + " " +
        escapeHtml(meeting.bodyLabel) + " &middot; " + escapeHtml(meeting.meetingTypeLabel) +
        " &middot; " + escapeHtml(formatDate(meeting.date)) + "</h2>" +
        '<div class="meeting-meta"><span>' + escapeHtml(meeting.meetingName) + "</span>" +
        meetingLink(meeting.agendaUrl, "Open agenda") + meetingLink(meeting.videoUrl, "Watch") + "</div>";
}

export function placementLine(r) {
    var parts = [];
    for (var k = 0; k < r.items.length; k++) {
        var item = r.items[k];
        parts.push(item.number === null
            ? "Item: " + escapeHtml(item.title)
            : "Item " + escapeHtml(item.number) + " " + escapeHtml(item.title));
    }
    if (r.matchingPageCount > 0) {
        parts.push((r.matchingPageCount === 1 ? "Matching page " : "Matching pages ") +
            r.matchingPages.join(", ") +
            (r.matchingPageCount > r.matchingPages.length
                ? " (" + escapeHtml(formatCount(r.matchingPageCount)) + " in all)"
                : ""));
    }
    return parts.length === 0 ? "" : '<div class="result-place">' + parts.join(" &middot; ") + "</div>";
}

export function otherMeetingsLine(r, meeting) {
    var named = [];
    for (var k = 0; k < r.meetings.length; k++) {
        var link = r.meetings[k];
        if (meeting !== null && link.meetingId === meeting.meetingId) continue;
        var item = link.agendaItem === null ? ""
            : ", item " + escapeHtml(link.agendaItem.number === null ? link.agendaItem.title : link.agendaItem.number);
        named.push(escapeHtml(formatDate(link.date)) + " " + escapeHtml(link.meetingName) +
            " (" + escapeHtml(link.role) + item + ")");
    }
    return named.length === 0 ? "" : '<div class="result-also">Also in ' + named.join("; ") + "</div>";
}

export function moreMatchesLine(group) {
    if (group.moreMatches === 0) return "";
    return '<div class="more-matches">' + escapeHtml(formatCount(group.moreMatches)) +
        (group.moreMatches === 1 ? " more match" : " more matches") + " in this meeting</div>";
}
