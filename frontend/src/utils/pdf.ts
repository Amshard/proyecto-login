import { jsPDF } from 'jspdf';
import autoTable, { type RowInput, type Styles, type UserOptions } from 'jspdf-autotable';
import type { Column } from '../components/DataTable';
import cdmxLogo from '../assets/cdmx2.jpg?inline';
import stcLogo from '../assets/stc.png?inline';

const LOGO_TOP = 10;
const LOGO_WIDTH = 140;
const LOGO_HEIGHT = (LOGO_WIDTH * 463) / 1504 + 5;
const STC_LOGO_HEIGHT = LOGO_HEIGHT + 5;
const STC_LOGO_WIDTH = (STC_LOGO_HEIGHT * 369) / 150;

function cellText<R>(column: Column<R>, row: R): string {
    return String(column.cell(row) ?? '');
}

interface PdfGroup<R> {
    key: (row: R) => string;
    label: (key: string) => string;
    total: (key: string, count: number) => string;
}

export interface PdfSection<R> {
    key: (row: R) => string;
    label: (row: R) => string;
    total?: (rows: R[]) => string;
    pageBreak?: boolean;
    /** Starts the heading under this column (index in columns) instead of at the left edge. */
    column?: number;
    /** Leaves out the thin line drawn above a top-level heading. */
    noLine?: boolean;
    /** Puts the section's total at the left edge, in bold at the rows' size, instead of centered. */
    totalLeft?: boolean;
}

/** Splits the rows into separate tables side by side, each with its title as the first column's header. */
export interface PdfTables<R> {
    key: (row: R) => string;
    title: (row: R) => string;
}

export interface PdfReport<R> {
    title: string;
    subtitle?: string;
    footerTitle?: string;
    columns: Column<R>[];
    rows: R[];
    countLabel?: string;
    countTitle?: string;
    countText?: (rows: R[]) => string | string[];
    noteLabel?: string;
    noteById?: boolean;
    countBold?: boolean;
    countUnderline?: boolean;
    countUnderlineSplit?: boolean;
    countRule?: boolean;
    countSplitNumber?: boolean;
    rowPadding?: number;
    fontSize?: number;
    rowsAlignWith?: string;
    group?: PdfGroup<R>;
    tables?: PdfTables<R>;
    sections?: PdfSection<R>[];
    keepTogether?: boolean;
    showCount?: boolean;
    unofficialNotes?: boolean;
    inset?: number;
    sortById?: boolean;
    centered?: boolean;
    oneLineHeaders?: boolean;
    columnPadding?: number;
    /** Prints the pages horizontally. */
    landscape?: boolean;
    /** An italic line under each row, starting under the given column (index in columns). */
    /** `span` columns wide (to the end by default); the columns after it show their `below` text. */
    rowNote?: { text: (row: R) => string; column?: number; span?: number };
    /** Prints the rows (not their notes) in bold. */
    boldRows?: boolean;
}

const byCode = (a: string, b: string) =>
    a.length === b.length
        ? a < b ? -1 : a > b ? 1 : 0
        : a.localeCompare(b, undefined, { numeric: true });

const clockTime = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = date.getHours();
    return `${pad(hours % 12 || 12)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${hours < 12 ? 'am' : 'pm'}`;
};

const TABLE_TOP = 75;
const GROUP_TABLE_TOP = 76;
const COUNT_PAGE_TOP = 96;
const SUBTITLE_SPACE = 14;
const COUNT_LINE_GAP = 18;

type TableLabel = { content: string; styles: Partial<Styles>; fromSection: boolean; column?: number };
type TableArea = { pageTop?: number; left?: number; right?: number; firstHeader?: string };

function splitBy<R>(rows: R[], key: (row: R) => string): R[][] {
    const runs: R[][] = [];
    rows.forEach((row, i) => {
        if (i === 0 || key(row) !== key(rows[i - 1])) runs.push([]);
        runs[runs.length - 1].push(row);
    });
    return runs;
}

function buildCatalogoPdfBlob<R>({
    title,
    subtitle,
    footerTitle = title,
    columns,
    rows: unsortedRows,
    countLabel = 'Registros',
    countTitle = countLabel,
    countText,
    noteLabel = countLabel,
    noteById = false,
    countBold = false,
    countUnderline = !countBold,
    countUnderlineSplit = false,
    countRule = false,
    countSplitNumber = false,
    rowPadding = 4,
    fontSize = 10,
    rowsAlignWith,
    group,
    tables,
    sections = [],
    keepTogether = false,
    showCount = true,
    unofficialNotes = false,
    inset = 0,
    sortById = true,
    centered = false,
    oneLineHeaders = false,
    columnPadding = 4,
    landscape = false,
    rowNote,
    boldRows = false,
}: PdfReport<R>): Blob {
    const idColumn = columns[0];
    const sortKeys = [...(group ? [group.key] : []), ...(tables ? [tables.key] : []), ...sections.map((s) => s.key)];
    const rows = [...unsortedRows].sort(
        (a, b) =>
            sortKeys.reduce((order, key) => order || byCode(key(a), key(b)), 0) ||
            (idColumn && sortById ? byCode(cellText(idColumn, a), cellText(idColumn, b)) : 0)
    );

    const orientation = landscape ? 'landscape' : 'portrait';
    const doc = new jsPDF({ orientation, unit: 'pt' });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const pageCenter = pageWidth / 2;

    const drawHeader = () => {
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text('SUBDIRECCIÓN GENERAL DE ADMINISTRACIÓN Y FINANZAS', pageCenter, 30, { align: 'center' });
        doc.text('COORDINACIÓN DE TAQUILLAS', pageCenter, 44, { align: 'center' });
        doc.setFontSize(11);
        doc.text(title, pageCenter, 62, { align: 'center' });
        if (subtitle) {
            doc.setFontSize(10);
            doc.text(subtitle, pageCenter, 76, { align: 'center' });
        }
        doc.setFont('helvetica', 'normal');
    };
    const headerShift = subtitle ? SUBTITLE_SPACE : 0;

    const gap = (points: number) => (points * rowPadding) / 4;

    const headingStyle = (level: number) => ({
        fontStyle: 'bold' as const,
        fontSize: level === 0 ? fontSize : fontSize - 1,
        lineWidth: { top: level === 0 ? 0.5 : 0, bottom: 0, left: 0, right: 0 },
        cellPadding: { top: gap(level === 0 ? 10 : 6), right: 4, bottom: gap(3), left: 4 + level * 14 },
    });

    const totalStyle = () => ({
        fontStyle: 'bold' as const,
        fontSize: fontSize - 1,
        halign: 'center' as const,
        cellPadding: { top: gap(3), right: 4, bottom: gap(6), left: 4 },
    });

    const textWidth = (text: string, size: number, style: 'normal' | 'bold') => {
        doc.setFontSize(size);
        doc.setFont('helvetica', style);
        const width = doc.getTextWidth(text);
        doc.setFontSize(fontSize);
        doc.setFont('helvetica', 'normal');
        return width;
    };

    const spacerWidth = (() => {
        if (rowsAlignWith === undefined || !sections.length) return 0;
        const heading = headingStyle(sections.length - 1);
        return heading.cellPadding.left + textWidth(rowsAlignWith, heading.fontSize, 'bold') - 4;
    })();
    const leftSpacer = spacerWidth + inset;
    const spacer: Column<R> = { header: '', cell: () => '' };
    const tableColumns: Column<R>[] = [...(leftSpacer ? [spacer] : []), ...columns, ...(inset ? [spacer] : [])];

    const hasTotals = columns.some((c) => c.total);
    const totalsRow = tableColumns.map((c) =>
        c.total ? String(rows.reduce((sum, row) => sum + (Number(cellText(c, row)) || 0), 0)) : ''
    );

    const headerWidth = (column: Column<R>) => textWidth(column.header, fontSize, 'bold');
    const fittedWidth = (column: Column<R>) =>
        Math.max(headerWidth(column), ...rows.map((row) => doc.getTextWidth(cellText(column, row)))) + 2 * columnPadding + (column.indent ?? 0);
    const columnStyles: Record<number, Partial<Styles>> = {};
    tableColumns.forEach((c, i) => {
        columnStyles[i] = {
            ...(oneLineHeaders && { minCellWidth: headerWidth(c) + 2 * columnPadding }),
            ...(c.fit && { cellWidth: fittedWidth(c) }),
            ...(c.left && { halign: 'left' as const }),
        };
    });
    if (leftSpacer) columnStyles[0] = { cellWidth: leftSpacer };
    if (inset) columnStyles[tableColumns.length - 1] = { cellWidth: inset };

    const tableBody = (tableRows: R[], headed: boolean) => {
        const body: RowInput[] = [];
        const spans: boolean[] = [];
        const blocks: number[] = [];
        let block = -1;
        let afterHeading = false;
        const push = (row: RowInput, span: boolean, heading = false) => {
            if (heading && !afterHeading) block += 1;
            afterHeading = heading;
            body.push(row);
            spans.push(span);
            blocks.push(Math.max(block, 0));
        };
        const spanRow = (content: string, styles: Partial<Styles>, heading: boolean, column = 0) => {
            const skip = column && column + (leftSpacer ? 1 : 0);
            push(
                [
                    ...(skip ? [{ content: '', colSpan: skip, styles }] : []),
                    { content, colSpan: tableColumns.length - skip, styles },
                ],
                true,
                heading
            );
        };
        const addRows = (sectionRows: R[], level: number) => {
            const section = sections[level];
            if (!section) {
                sectionRows.forEach((row, i) => {
                    const previous = sectionRows[i - 1];
                    push(
                        tableColumns.map((c) => {
                            const text = c.repeatKey && previous && c.repeatKey(row) === c.repeatKey(previous) ? '' : cellText(c, row);
                            return boldRows || c.bold ? { content: text, styles: { fontStyle: 'bold' as const } } : text;
                        }),
                        false
                    );
                    if (rowNote) {
                        const noteStyle = { fontStyle: 'italic' as const, cellPadding: { top: 0, right: 4, bottom: gap(4), left: 4 } };
                        const start = rowNote.column ? rowNote.column + (leftSpacer ? 1 : 0) : 0;
                        const span = rowNote.span ?? tableColumns.length - start;
                        push(
                            [
                                ...(start ? [{ content: '', colSpan: start, styles: noteStyle }] : []),
                                { content: rowNote.text(row), colSpan: span, styles: noteStyle },
                                ...tableColumns.slice(start + span).map((c) => ({
                                    content: c.below?.(row) ?? '',
                                    styles: { ...noteStyle, ...(c.center && { halign: 'center' as const }) },
                                })),
                            ],
                            true
                        );
                    }
                });
                return;
            }
            splitBy(sectionRows, section.key).forEach((group) => {
                // A section with an empty label has no heading row, only its total.
                const label = section.label(group[0]);
                if (label && !(headed && level === 0)) spanRow(label, { ...headingStyle(level), ...(section.noLine && { lineWidth: 0 }) }, true, section.column);
                addRows(group, level + 1);
                if (section.total)
                    spanRow(
                        section.total(group),
                        { ...totalStyle(), ...(section.totalLeft && { halign: 'left' as const, fontSize, fontStyle: 'bold' as const }) },
                        false
                    );
            });
        };
        addRows(tableRows, 0);
        return { body, spans, blocks };
    };

    const BOTTOM_MARGIN = 40;

    /* Group headings over the column headers: neighboring columns with the same `above` text share one centered
       heading, underlined (like DataTable's above row). Only text `above` values count in the PDF. The columns with
       no group show their header on this top row, next to the group headings, and leave the row below empty. */
    const aboveText = (c: Column<R>) => (typeof c.above === 'string' ? c.above : '');
    const hasAbove = tableColumns.some((c) => aboveText(c));
    const headerRowIndex = hasAbove ? 1 : 0;
    const aboveRow = (header: (c: Column<R>, i: number) => string) => {
        const groups: { content: string; colSpan: number; group: boolean; center: boolean }[] = [];
        tableColumns.forEach((c, i) => {
            const text = aboveText(c);
            const last = groups[groups.length - 1];
            if (text && last?.group && last.content === text && aboveText(tableColumns[i - 1]) === text) last.colSpan += 1;
            else if (text) groups.push({ content: text, colSpan: 1, group: true, center: true });
            else groups.push({ content: header(c, i), colSpan: 1, group: false, center: !!c.centerHeader });
        });
        return groups.map(({ content, colSpan, group, center }) => ({
            content,
            colSpan,
            styles: {
                ...(center && { halign: 'center' as const }),
                lineWidth: { top: 1, bottom: group ? 0.5 : 0, left: 0, right: 0 },
            },
        }));
    };

    /** The heading repeated in the table header on every page, starting under its column. */
    const labelRow = ({ content, styles, column }: TableLabel) => {
        const skip = column ? column + (leftSpacer ? 1 : 0) : 0;
        return [
            ...(skip ? [{ content: '', colSpan: skip, styles }] : []),
            { content, colSpan: tableColumns.length - skip, styles },
        ];
    };

    const tableOptions = (
        body: RowInput[],
        spans: boolean[],
        foot: RowInput[] | undefined,
        top: number,
        styles: typeof columnStyles,
        label?: TableLabel,
        area: TableArea = {}
    ): UserOptions => {
        const first = leftSpacer ? 1 : 0;
        const header = (c: Column<R>, i: number) => (i === first && area.firstHeader) || c.header;
        const widthOf = (c: Column<R>, i: number) => textWidth(header(c, i), fontSize, 'bold');
        // A table sharing the page gets half the side spacers and room for its longer header on one line.
        const areaStyles = { ...styles };
        if (area.firstHeader) {
            areaStyles[first] = { ...styles[first], minCellWidth: widthOf(tableColumns[first], first) + 2 * columnPadding };
            if (leftSpacer) areaStyles[0] = { cellWidth: leftSpacer / 2 };
            if (inset) areaStyles[tableColumns.length - 1] = { cellWidth: inset / 2 };
        }
        return {
            theme: 'plain',
            head: [
                ...(hasAbove ? [aboveRow(header)] : []),
                tableColumns.map((c, i) => {
                    // Under the group headings the header row has no top line of its own; the columns with no group
                    // already showed their header on the top row.
                    const content = hasAbove && !aboveText(c) ? '' : header(c, i);
                    const styles = {
                        ...(c.centerHeader && { halign: 'center' as const }),
                        ...(hasAbove && { lineWidth: { top: 0, bottom: 1, left: 0, right: 0 } }),
                    };
                    return Object.keys(styles).length ? { content, styles } : content;
                }),
                ...(label ? [labelRow(label)] : []),
            ],
            body,
            foot,
            showFoot: 'lastPage',
            styles: { fontSize, cellPadding: { top: 4, right: columnPadding, bottom: 4, left: columnPadding }, lineColor: [0, 0, 0], ...(centered && { halign: 'center' as const }) },
            columnStyles: areaStyles,
            bodyStyles: { cellPadding: { top: rowPadding, right: columnPadding, bottom: rowPadding, left: columnPadding } },
            headStyles: {
                fillColor: false,
                textColor: [0, 0, 0],
                fontStyle: 'bold',
                lineWidth: { top: 1, bottom: 1, left: 0, right: 0 },
                lineColor: [0, 0, 0],
            },
            footStyles: {
                fillColor: false,
                textColor: [0, 0, 0],
                fontStyle: 'normal',
                fontSize: 9,
                cellPadding: { top: 8, right: 4, bottom: 4, left: 4 },
                lineWidth: 0,
            },
            willDrawCell: ({ section, row, column, cell }) => {
                if (section === 'foot' || (section === 'head' && row.index !== headerRowIndex)) return;
                if (section === 'body' && spans[row.index]) return;
                const pdfColumn = tableColumns[column.index];
                let offset = pdfColumn?.indent ?? 0;
                if (pdfColumn?.center && section === 'body' && (!pdfColumn.header || pdfColumn.centerHeader)) {
                    // With no header to center under, the text is centered in the cell, like its `below` text. Under a
                    // centered header too: centering under the header's text would push a value wider than the header
                    // (a date under "Fecha") out of its cell, over the column beside it.
                    cell.styles.halign = 'center';
                } else if (pdfColumn?.center && section === 'body') {
                    const width = widthOf(pdfColumn, column.index);
                    // Measuring the width resets the font, so the cell's own (e.g. bold) font is set back before measuring and drawing its text.
                    doc.setFont('helvetica', cell.styles.fontStyle);
                    offset += (width - doc.getTextWidth(cell.text.join(''))) / 2;
                }
                if (!offset) return;
                cell.styles.cellPadding = {
                    top: cell.padding('top'),
                    right: cell.padding('right'),
                    bottom: cell.padding('bottom'),
                    left: cell.padding('left') + offset,
                };
            },
            didDrawCell: ({ section, cell }) => {
                const text = cell.text.join('');
                if (section !== 'foot' || !text) return;
                doc.setFontSize(20);
                const startX = cell.x + cell.padding('right');
                const endX = startX + doc.getTextWidth(text);
                doc.setLineWidth(0.75);
                doc.line(startX, cell.y + 1, endX, cell.y + 1);
                doc.line(startX, cell.y + 3, endX, cell.y + 3);
            },
            startY: top,
            margin: { left: area.left ?? 20, right: area.right ?? 20, top: area.pageTop ?? top, bottom: BOTTOM_MARGIN },
        };
    };

    type DrawnTable = { finalY: number; columns: { width: number }[]; head: { height: number }[]; body: { height: number }[] };
    const lastTable = (pdf: jsPDF) => (pdf as unknown as { lastAutoTable: DrawnTable }).lastAutoTable;
    const lastTableY = () => lastTable(doc).finalY;

    const drawTable = (tableRows: R[], showTotals: boolean, top: number, label?: TableLabel, area?: TableArea) => {
        const { body, spans, blocks } = tableBody(tableRows, label?.fromSection ?? false);
        const foot = hasTotals && showTotals ? [totalsRow] : undefined;
        if (!keepTogether) {
            autoTable(doc, tableOptions(body, spans, foot, top, columnStyles, label, area));
            return;
        }
        const scratch = new jsPDF({ orientation, unit: 'pt' });
        autoTable(scratch, {
            ...tableOptions(body, spans, foot, top, columnStyles, label),
            rowPageBreak: 'avoid',
            willDrawCell: undefined,
            didDrawCell: undefined,
            didDrawPage: undefined,
        });
        const measured = lastTable(scratch);
        const room = pageHeight - BOTTOM_MARGIN - top - measured.head.reduce((sum, r) => sum + r.height, 0) - 1;
        const pageStarts = [0];
        let used = 0;
        splitBy(
            body.map((_, i) => i),
            (i) => String(blocks[i])
        ).forEach((block) => {
            const height = block.reduce((sum, i) => sum + measured.body[i].height, 0);
            if (used > 0 && used + height > room) {
                pageStarts.push(block[0]);
                used = 0;
            }
            used += height;
        });
        const fixedWidths = Object.fromEntries(
            measured.columns.map((c, i) => [i, { ...columnStyles[i], cellWidth: c.width }])
        );
        pageStarts.forEach((start, page) => {
            const end = pageStarts[page + 1] ?? body.length;
            const last = page === pageStarts.length - 1;
            if (page > 0) doc.addPage();
            autoTable(doc, {
                ...tableOptions(body.slice(start, end), spans.slice(start, end), last ? foot : undefined, top, fixedWidths, label),
                rowPageBreak: 'avoid',
            });
        });
    };
    let finalY: number;

    if (group) {
        const groups = splitBy(rows, group.key);
        groups.forEach((groupRows, index) => {
            const key = group.key(groupRows[0]);
            if (index > 0) doc.addPage();
            drawTable(groupRows, index === groups.length - 1, GROUP_TABLE_TOP + headerShift, {
                content: group.label(key),
                styles: { fontSize: 10, lineWidth: 0 },
                fromSection: false,
            });
            let totalY = lastTableY() + 18;
            if (totalY > pageHeight - 50) {
                doc.addPage();
                totalY = GROUP_TABLE_TOP + headerShift + 10;
            }
            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            doc.text(group.total(key, groupRows.length), pageCenter, totalY, { align: 'center' });
            doc.setFont('helvetica', 'normal');
            finalY = totalY;
        });
        finalY ??= lastTableY();
    } else if (tables) {
        const pageTop = TABLE_TOP + headerShift;
        const parts = splitBy(rows, tables.key);
        const width = (pageWidth - 40) / parts.length;
        const ends: number[] = [];
        parts.forEach((tableRows, index) => {
            const left = 20 + index * width;
            doc.setPage(1);
            drawTable(tableRows, index === parts.length - 1, pageTop, undefined, {
                pageTop,
                left,
                right: pageWidth - left - width,
                firstHeader: tables.title(tableRows[0]),
            });
            ends.push(doc.getCurrentPageInfo().pageNumber * pageHeight + lastTableY());
        });
        // Carries on below the longest table, on the page where it ends.
        const end = Math.max(...ends);
        doc.setPage(Math.floor(end / pageHeight));
        finalY = end % pageHeight;
    } else {
        const pageSection = sections[0]?.pageBreak ? sections[0] : undefined;
        const pages = pageSection ? splitBy(rows, pageSection.key) : [rows];
        const pageHeadingStyles = { ...headingStyle(0), lineWidth: 0 };
        pages.forEach((pageRows, index) => {
            if (index > 0) doc.addPage();
            // An empty label adds no heading row to the page.
            const content = pageSection?.label(pageRows[0]);
            const label = pageSection && content ? {
                content,
                styles: pageHeadingStyles,
                fromSection: true,
                column: pageSection.column,
            } : undefined;
            drawTable(pageRows, index === pages.length - 1, TABLE_TOP + headerShift, label);
        });
        finalY = lastTableY();
    }

    if (showCount) {
        const countLines = [countText ? countText(rows) : `${countTitle}: ${rows.length}`].flat();
        const lastLineOffset = (countLines.length - 1) * COUNT_LINE_GAP;
        let countLabelY = finalY + 18;
        if (countLabelY + lastLineOffset > pageHeight - BOTTOM_MARGIN) {
            doc.addPage();
            countLabelY = COUNT_PAGE_TOP + headerShift;
        }
        doc.setFontSize(fontSize - 1);
        doc.setFont('helvetica', countBold || countUnderlineSplit ? 'bold' : 'normal');
        let countNumberX = pageCenter;

        countLines.forEach((countLabelText, line) => {
            const lineY = countLabelY + line * COUNT_LINE_GAP;
            doc.text(countLabelText, pageCenter, lineY, { align: 'center' });

            const countLabelWidth = doc.getTextWidth(countLabelText);
            const countStartX = pageCenter - countLabelWidth / 2;
            const countEndX = pageCenter + countLabelWidth / 2;
            if (line === 0) countNumberX = countStartX + doc.getTextWidth(`${countTitle}: `);

            const countSegments = (() => {
                const match = countSplitNumber ? /\d+/.exec(countLabelText) : null;
                if (!match) return [[countStartX, countEndX]];
                const before = countLabelText.slice(0, match.index);
                const after = countLabelText.slice(match.index + match[0].length);
                const numberStartX = countStartX + doc.getTextWidth(before);
                const numberEndX = numberStartX + doc.getTextWidth(match[0]);
                return [
                    [countStartX, countStartX + doc.getTextWidth(before.trimEnd())],
                    [numberStartX, numberEndX],
                    [countEndX - doc.getTextWidth(after.trimStart()), countEndX],
                ].filter(([startX, endX]) => endX > startX);
            })();

            if (countRule) {
                const ruleY = lineY - fontSize - 2;
                doc.setLineWidth(0.75);
                countSegments.forEach(([startX, endX]) => doc.line(startX, ruleY, endX, ruleY));
            }

            if (countUnderline) {
                const doubleUnderline = (startX: number, endX: number) => {
                    doc.line(startX, lineY + 3, endX, lineY + 3);
                    doc.line(startX, lineY + 5, endX, lineY + 5);
                };
                doc.setLineWidth(0.75);
                if (countUnderlineSplit) {
                    doubleUnderline(countStartX, countStartX + doc.getTextWidth(countTitle));
                    doubleUnderline(countNumberX, countEndX);
                } else {
                    countSegments.forEach(([startX, endX]) => doubleUnderline(startX, endX));
                }
            }
        });

        let noteY = countLabelY + lastLineOffset + 20;
        let unofficialCount = 0;
        doc.setFontSize(8);
        doc.setFont('helvetica', countUnderlineSplit ? 'bold' : 'normal');
        if (idColumn && unofficialNotes) {
            rows.forEach((row, index) => {
                if (!/^0+$/.test(cellText(idColumn, row).trim())) return;
                unofficialCount += 1;
                if (noteY > pageHeight - 50) {
                    doc.addPage();
                    noteY = 40;
                }
                doc.text(
                    `Menos ${unofficialCount} por la ${noteLabel} ${noteById ? cellText(idColumn, row).trim() : index + 1} que no es oficial`,
                    countUnderlineSplit ? countNumberX : pageCenter,
                    noteY,
                    { align: countUnderlineSplit ? 'left' : 'center' }
                );
                noteY += 12;
            });
        }
        doc.setFont('helvetica', 'normal');
    }

    const now = new Date();
    const generatedAt = [
        'FECHA:',
        now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        clockTime(now),
    ].join('         ');

    const footerY = pageHeight - 20;
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.addImage(stcLogo, 'PNG', 20, LOGO_TOP, STC_LOGO_WIDTH, STC_LOGO_HEIGHT);
        doc.addImage(cdmxLogo, 'JPEG', pageWidth - 20 - LOGO_WIDTH, LOGO_TOP, LOGO_WIDTH, LOGO_HEIGHT);
        drawHeader();
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.text(footerTitle, 40, footerY);
        doc.text(generatedAt, pageCenter, footerY, { align: 'center' });
        doc.text(`Página ${i} de ${pageCount}`, pageWidth - 40, footerY, { align: 'right' });
        doc.setFont('helvetica', 'normal');
    }

    return doc.output('blob');
}

export function openPdf<R>(report: PdfReport<R>) {
    const url = URL.createObjectURL(buildCatalogoPdfBlob(report));
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
