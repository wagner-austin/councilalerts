const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function escapeHtml(text) {
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(text));
    return div.innerHTML;
}

export function escapeAttr(text) {
    return escapeHtml(text).replace(/"/g, "&quot;");
}

export function isHttpUrl(s) {
    if (typeof s !== "string" || s.length === 0) return false;
    return s.indexOf("http://") === 0 || s.indexOf("https://") === 0;
}

export function formatCount(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function parseHmsSeconds(text) {
    if (typeof text !== "string" || text.length === 0) return null;
    var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
    if (!m) return null;
    if (m[3] !== undefined) {
        return parseInt(m[1], 10) * 3600 +
            parseInt(m[2], 10) * 60 +
            parseInt(m[3], 10);
    }
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

const DEEP_LINK_LEAD_SECONDS = 4;

function computeDeepLinkSeconds(deepLinkSeconds, firstPageTimestamp) {
    if (typeof deepLinkSeconds === "number") {
        return Math.max(0, deepLinkSeconds - DEEP_LINK_LEAD_SECONDS);
    }
    return parseHmsSeconds(firstPageTimestamp);
}

export function isYouTubeUrl(url) {
    return url.indexOf("youtube.com/watch") !== -1 || url.indexOf("youtu.be/") !== -1;
}

export function youTubeUrlAt(url, seconds) {
    if (seconds === null || seconds <= 0 || !isYouTubeUrl(url)) return url;
    var sep = url.indexOf("?") !== -1 ? "&" : "?";
    return url + sep + "t=" + String(seconds) + "s";
}

export function timestampedUrl(url, deepLinkSeconds, firstPageTimestamp) {
    return youTubeUrlAt(url, computeDeepLinkSeconds(deepLinkSeconds, firstPageTimestamp));
}

export function formatDate(iso) {
    if (!iso) return "";
    var parts = iso.split("-");
    if (parts.length !== 3) return iso;
    var m = parseInt(parts[1], 10) - 1;
    var d = parseInt(parts[2], 10);
    var y = parts[0];
    return MONTHS[m] + ". " + String(d) + ", " + y;
}

export function dateRange(oldest, newest) {
    if (!oldest || !newest) return "";
    return formatDate(oldest) + " to " + formatDate(newest);
}

export function highlightSnippet(snippet) {

    var SENTINEL_OPEN = "\u0001MO\u0001";
    var SENTINEL_CLOSE = "\u0001MC\u0001";
    var html = snippet
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/&lt;&lt;/g, SENTINEL_OPEN)
        .replace(/&gt;&gt;/g, SENTINEL_CLOSE);
    html = html.replace(/(https?:\/\/[^\s<>"'\)]+)/g, function (match) {
        var stripped = match.replace(/\u0001M[OC]\u0001/g, "");
        var trailingMatch = stripped.match(/[.,;:!?]+$/);
        var trailingPunct = trailingMatch !== null ? trailingMatch[0] : "";
        var bareUrl = stripped.slice(0, stripped.length - trailingPunct.length);
        return '<a href="' + bareUrl + '" target="_blank" rel="noopener">' + bareUrl + '</a>' + trailingPunct;
    });
    return html
        .replace(/\u0001MO\u0001/g, "<mark>")
        .replace(/\u0001MC\u0001/g, "</mark>")
        .replace(
            /\[(\d{1,2}:\d{2}(?::\d{2})?(?:\s*-\s*\d{1,2}:\d{2}(?::\d{2})?)?)\]/g,
            '<span class="ts-pill">[$1]</span>',
        );
}

function highlightTerms(text, query) {
    var words = query.split(/\s+/).filter(function (w) { return w.length > 2; }).sort(function (a, b) { return b.length - a.length; });
    if (words.length === 0) return escapeHtml(text);
    var pattern = new RegExp("(" + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "gi");
    return text.split(pattern).map(function (part, index) {
        var escaped = escapeHtml(part);
        return index % 2 === 1 ? "<mark>" + escaped + "</mark>" : escaped;
    }).join("");
}

const URL_RE = /(https?:\/\/[^\s<>"'\)]+)/g;

function linkifyAndHighlight(text, query) {
    var parts = text.split(URL_RE);
    var result = "";
    for (var i = 0; i < parts.length; i++) {
        if (i % 2 === 0) {
            result += highlightTerms(parts[i], query);
        } else {
            var rawUrl = parts[i];
            var trailingMatch = rawUrl.match(/[.,;:!?]+$/);
            var trailingPunct = "";
            if (trailingMatch !== null) {
                trailingPunct = trailingMatch[0];
                rawUrl = rawUrl.slice(0, rawUrl.length - trailingPunct.length);
            }
            result += '<a href="' + escapeAttr(rawUrl) +
                '" target="_blank" rel="noopener">' +
                escapeHtml(rawUrl) + '</a>';
            if (trailingPunct.length > 0) {
                result += escapeHtml(trailingPunct);
            }
        }
    }
    return result;
}

function timestampPill(marker, videoUrl) {
    var start = marker.split(/\s*-\s*/)[0];
    var seconds = parseHmsSeconds(start);
    if (videoUrl && seconds !== null && isYouTubeUrl(videoUrl)) {
        return '<a class="ts-pill" href="' + escapeAttr(youTubeUrlAt(videoUrl, seconds)) +
            '" target="_blank" rel="noopener">[' + marker + ']</a>';
    }
    return '<span class="ts-pill">[' + marker + ']</span>';
}

export function formatPageContent(text, query, videoUrl) {
    var highlighted = linkifyAndHighlight(text, query);
    highlighted = highlighted.replace(
        /\[(\d{1,2}:\d{2}(?::\d{2})?(?:\s*-\s*\d{1,2}:\d{2}(?::\d{2})?)?)\]/g,
        function (_m, marker) { return timestampPill(marker, videoUrl); },
    );
    var paragraphs = highlighted.split(/\n{2,}/);
    if (paragraphs.length <= 1) {
        paragraphs = highlighted.split(/\n/);
    }
    return paragraphs
        .filter(function (p) { return p.trim().length > 0; })
        .map(function (p) { return "<p>" + p.trim() + "</p>"; })
        .join("");
}
