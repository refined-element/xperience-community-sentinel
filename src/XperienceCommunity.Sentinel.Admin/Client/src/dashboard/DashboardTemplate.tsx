import React, { useState } from 'react';
import { usePageCommand } from '@kentico/xperience-admin-base';
import {
    Button,
    ButtonColor,
    ButtonSize,
    ButtonType,
    Card,
    Colors,
    Column,
    Cols,
    Divider,
    DividerOrientation,
    Icon,
    InfoCard,
    Inline,
    Link,
    LinkButton,
    ProgressBar,
    Row,
    SimpleStatusSize,
    Spacing,
    Stack,
} from '@kentico/xperience-admin-components';
import { CleanStatus, Code, EmptyState, FeedbackBar, Muted, Page, PageHeader, SeverityStatus, pluralize, severityToken, type Feedback } from '../shared/ui';

// Keep this file server-contract-shaped: the exported interfaces mirror
// SentinelDashboardPage.DashboardClientProperties on the C# side. If you add a
// field server-side, mirror it here and recompile both halves.

interface ScanSummary {
    readonly runId: number;
    readonly startedAt: string;
    readonly status: string;
    readonly trigger: string;
    readonly totalFindings: number;
    readonly errorCount: number;
    readonly warningCount: number;
    readonly infoCount: number;
    readonly durationSeconds: number;
    readonly sentinelVersion: string;
}

interface RuleCount {
    readonly ruleId: string;
    readonly category: string;
    readonly totalCount: number;
    readonly activeCount: number;
    readonly remediationTitle: string | null;
    readonly remediationSummary: string | null;
}

interface TrendPoint {
    readonly date: string;
    readonly errors: number;
    readonly warnings: number;
    readonly info: number;
}

interface DashboardClientProperties {
    readonly hasScans: boolean;
    readonly latestScan: ScanSummary | null;
    readonly previousScan: ScanSummary | null;
    readonly recentScans: ReadonlyArray<ScanSummary>;
    readonly topRules: ReadonlyArray<RuleCount>;
    readonly trend: ReadonlyArray<TrendPoint>;
    readonly scheduledTasksUrl: string;
    readonly findingsUrl: string;
    readonly scanHistoryUrl: string;
}

interface DashboardRefreshResult {
    readonly data: DashboardClientProperties;
}

interface RunNowResult {
    readonly success: boolean;
    readonly scanRunId: number;
    readonly totalFindings: number;
    readonly message: string;
}

export const DashboardTemplate = (initial: DashboardClientProperties) => {
    const [data, setData] = useState<DashboardClientProperties>(initial);
    const [runNowFeedback, setRunNowFeedback] = useState<Feedback | null>(null);

    // Kentico's Command<T> only exposes `execute` — no built-in pending flag. Track in-flight
    // state locally via useState; wrap execute in handlers that toggle around the call so the
    // buttons disable each other and the "…ing" labels work.
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isRunning, setIsRunning] = useState(false);

    const { execute: refreshCmd } = usePageCommand<DashboardRefreshResult>('GetDashboardData', {
        after: (result) => {
            setIsRefreshing(false);
            if (result?.data) {
                setData(result.data);
            }
        },
    });
    const refresh = () => { setIsRefreshing(true); refreshCmd(); };

    const { execute: runNowCmd } = usePageCommand<RunNowResult>('RunScanNow', {
        after: (result) => {
            setIsRunning(false);
            if (!result) return;
            setRunNowFeedback({
                tone: result.success ? 'success' : 'error',
                text: result.message,
            });
            // Auto-refresh the dashboard when a manual scan succeeded so the new scan-row
            // lands at the top of the "Recent scans" list without a page reload.
            if (result.success) {
                refresh();
            }
        },
    });
    const runNow = () => { setIsRunning(true); runNowCmd(); };

    if (!data.hasScans) {
        return <NoScansState scheduledTasksUrl={data.scheduledTasksUrl} onRunNow={() => runNow()} isRunning={isRunning} runNowFeedback={runNowFeedback} />;
    }

    return (
        <Page maxWidth={1200}>
            <PageHeader
                title="Sentinel dashboard"
                description={data.latestScan ? `Last scan: #${data.latestScan.runId} · ${formatRelative(data.latestScan.startedAt)}` : 'No scans yet.'}
                actions={
                    <>
                        <Button
                            type={ButtonType.Button}
                            label={isRunning ? 'Running…' : 'Run scan now'}
                            onClick={() => { setRunNowFeedback(null); runNow(); }}
                            size={ButtonSize.S}
                            color={ButtonColor.Primary}
                            disabled={isRunning || isRefreshing}
                        />
                        <Button
                            type={ButtonType.Button}
                            label={isRefreshing ? 'Refreshing…' : 'Refresh'}
                            onClick={() => refresh()}
                            size={ButtonSize.S}
                            color={ButtonColor.Secondary}
                            disabled={isRefreshing || isRunning}
                        />
                    </>
                }
            />

            {runNowFeedback && <FeedbackBar feedback={runNowFeedback} onDismiss={() => setRunNowFeedback(null)} />}

            <KpiRow scan={data.latestScan} previous={data.previousScan} />

            <Card headline="30-day severity trend">
                <TrendChart trend={data.trend} />
            </Card>

            <Row spacing={Spacing.XL}>
                <Column cols={Cols.Col12} colsLg={Cols.Col7}>
                    <Card headline="Recent scans" fullHeight footer={<Link href={data.scanHistoryUrl} text="View all scans" />}>
                        <RecentScansList scans={data.recentScans} />
                    </Card>
                </Column>
                <Column cols={Cols.Col12} colsLg={Cols.Col5}>
                    <Card headline="Top rule offenders" fullHeight footer={<Link href={data.findingsUrl} text="View findings" />}>
                        <TopRulesList rules={data.topRules} />
                    </Card>
                </Column>
            </Row>

            <Card headline="Scan cadence">
                <p style={{ margin: 0 }}>
                    Cadence is configured in <Link href={data.scheduledTasksUrl} text="Scheduled tasks" />. Sentinel runs on
                    whatever interval you set there — edit the row named <Code>XperienceCommunity.SentinelScan</Code> to change
                    it or click <em>Run scan now</em> above for an on-demand run.
                </p>
            </Card>
        </Page>
    );
};

const NoScansState = ({
    scheduledTasksUrl,
    onRunNow,
    isRunning,
    runNowFeedback,
}: {
    scheduledTasksUrl: string;
    onRunNow: () => void;
    isRunning: boolean;
    runNowFeedback: Feedback | null;
}) => (
    <Page maxWidth={720}>
        <EmptyState
            headline="No scans recorded yet"
            action={
                <Inline spacingX={Spacing.M}>
                    <Button
                        type={ButtonType.Button}
                        label={isRunning ? 'Running first scan…' : 'Run scan now'}
                        onClick={onRunNow}
                        size={ButtonSize.M}
                        color={ButtonColor.Primary}
                        disabled={isRunning}
                    />
                    <LinkButton href={scheduledTasksUrl} label="Open Scheduled tasks" size={ButtonSize.M} color={ButtonColor.Secondary} />
                </Inline>
            }
        >
            Sentinel's tables are provisioned and the scheduled task is registered. Run your first scan right now, or
            configure a cadence in Scheduled tasks and wait for the next tick.
        </EmptyState>
        {runNowFeedback && <FeedbackBar feedback={runNowFeedback} />}
    </Page>
);

const KpiRow = ({ scan, previous }: { scan: ScanSummary | null; previous: ScanSummary | null }) => {
    if (!scan) return null;
    // For severity tiles (Errors/Warnings/Info) a DECREASE is a good thing. The tile's detail
    // line says so in words ("3 fewer than the previous scan") instead of relying on a red/green
    // chip, so the direction is readable without colour.
    const tiles = [
        { caption: 'Total findings', value: scan.totalFindings, prev: previous?.totalFindings, tooltip: 'All findings in the latest scan, including acknowledged and snoozed ones.' },
        { caption: 'Errors', value: scan.errorCount, prev: previous?.errorCount, tooltip: 'Findings with Error severity in the latest scan.' },
        { caption: 'Warnings', value: scan.warningCount, prev: previous?.warningCount, tooltip: 'Findings with Warning severity in the latest scan.' },
        { caption: 'Info', value: scan.infoCount, prev: previous?.infoCount, tooltip: 'Findings with Info severity in the latest scan.' },
    ];
    return (
        <Row spacing={Spacing.L}>
            {tiles.map((t) => (
                <Column key={t.caption} cols={Cols.Col12} colsSm={Cols.Col6} colsLg={Cols.Col3}>
                    <InfoCard caption={t.caption} tooltip={t.tooltip} text={t.value.toLocaleString()} details={describeDelta(delta(t.value, t.prev))} />
                </Column>
            ))}
        </Row>
    );
};

const delta = (current: number, previous: number | undefined): number | null =>
    previous === undefined || previous === null ? null : current - previous;

const describeDelta = (d: number | null): string => {
    if (d === null) return 'No previous scan to compare';
    if (d === 0) return 'No change since the previous scan';
    return d > 0
        ? `${d.toLocaleString()} more than the previous scan`
        : `${Math.abs(d).toLocaleString()} fewer than the previous scan`;
};

// 30-day stacked-area sparkline, hand-rolled SVG so we don't depend on a chart library and
// the bundle stays small (the admin package ships no area/line chart). Fills use the admin's
// alert / warning / low-emphasis tokens; the visible legend names each series.
const TrendChart = ({ trend }: { trend: ReadonlyArray<TrendPoint> }) => {
    if (trend.length === 0) {
        return <Muted>No scan history in the last 30 days.</Muted>;
    }
    const maxTotal = Math.max(1, ...trend.map((p) => p.errors + p.warnings + p.info));
    const width = 1000; // internal SVG coordinate — scales via viewBox / width:100%
    const height = 120;
    const padding = { top: 8, right: 8, bottom: 24, left: 8 };
    const innerWidth = width - padding.left - padding.right;
    const innerHeight = height - padding.top - padding.bottom;
    const step = trend.length > 1 ? innerWidth / (trend.length - 1) : innerWidth;

    const project = (value: number) => innerHeight - (value / maxTotal) * innerHeight + padding.top;

    const buildArea = (valueOf: (p: TrendPoint) => number, stackBelowOf: (p: TrendPoint) => number) => {
        const top = trend.map((p, i) => `${padding.left + i * step},${project(stackBelowOf(p) + valueOf(p))}`).join(' L ');
        const bottom = [...trend]
            .reverse()
            .map((p, idx) => {
                const i = trend.length - 1 - idx;
                return `${padding.left + i * step},${project(stackBelowOf(p))}`;
            })
            .join(' L ');
        return `M ${top} L ${bottom} Z`;
    };

    const infoArea = buildArea((p) => p.info, () => 0);
    const warningArea = buildArea((p) => p.warnings, (p) => p.info);
    const errorArea = buildArea((p) => p.errors, (p) => p.info + p.warnings);

    // Axis labels — just the oldest and newest dates, plus a midpoint, to keep the sparkline
    // uncluttered.
    const firstLabel = trend[0]?.date ?? '';
    const lastLabel = trend[trend.length - 1]?.date ?? '';
    const midLabel = trend[Math.floor(trend.length / 2)]?.date ?? '';
    const latest = trend[trend.length - 1];

    return (
        <Stack spacing={Spacing.S}>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                style={{ width: '100%', height: 'auto', display: 'block' }}
                role="img"
                aria-label={`30-day severity trend from ${firstLabel} to ${lastLabel}. Latest day: ${latest.errors} errors, ${latest.warnings} warnings, ${latest.info} info.`}
            >
                <path d={infoArea} fill={severityToken('Info')} opacity={0.25} />
                <path d={warningArea} fill={severityToken('Warning')} opacity={0.6} />
                <path d={errorArea} fill={severityToken('Error')} opacity={0.85} />
                <text x={padding.left} y={height - 6} fontSize="12" fill={Colors.TextLowEmphasis}>{firstLabel}</text>
                <text x={width / 2} y={height - 6} fontSize="12" fill={Colors.TextLowEmphasis} textAnchor="middle">{midLabel}</text>
                <text x={width - padding.right} y={height - 6} fontSize="12" fill={Colors.TextLowEmphasis} textAnchor="end">{lastLabel}</text>
            </svg>
            <Inline spacingX={Spacing.L}>
                <LegendItem color={severityToken('Error')} label="Errors" />
                <LegendItem color={severityToken('Warning')} label="Warnings" />
                <LegendItem color={severityToken('Info')} label="Info" />
            </Inline>
        </Stack>
    );
};

const LegendItem = ({ color, label }: { color: string; label: string }) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Spacing.XS, color: Colors.TextLowEmphasis }}>
        <span aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: color }} />
        {label}
    </span>
);

const RecentScansList = ({ scans }: { scans: ReadonlyArray<ScanSummary> }) => {
    if (scans.length === 0) {
        return <Muted>No recent scans.</Muted>;
    }
    return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {scans.map((s, i) => (
                <li key={s.runId}>
                    {i > 0 && <Divider orientation={DividerOrientation.Horizontal} />}
                    <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr auto', gap: Spacing.L, alignItems: 'center', padding: `${Spacing.M} 0` }}>
                        <Muted as="span"><Code>#{s.runId}</Code></Muted>
                        <div>
                            <div>{formatRelative(s.startedAt)} · {s.trigger}</div>
                            <Muted>{s.durationSeconds.toFixed(1)}s · {s.status} · v{s.sentinelVersion}</Muted>
                        </div>
                        <SeverityCounts scan={s} />
                    </div>
                </li>
            ))}
        </ul>
    );
};

const SeverityCounts = ({ scan }: { scan: ScanSummary }) => (
    <Inline spacingX={Spacing.S}>
        {scan.errorCount > 0 && <SeverityStatus severity="Error" size={SimpleStatusSize.XS} label={pluralize(scan.errorCount, 'error')} />}
        {scan.warningCount > 0 && <SeverityStatus severity="Warning" size={SimpleStatusSize.XS} label={pluralize(scan.warningCount, 'warning')} />}
        {scan.infoCount > 0 && <SeverityStatus severity="Info" size={SimpleStatusSize.XS} label={`${scan.infoCount.toLocaleString()} info`} />}
        {scan.totalFindings === 0 && <CleanStatus label="Clean" />}
    </Inline>
);

const TopRulesList = ({ rules }: { rules: ReadonlyArray<RuleCount> }) => {
    const [expanded, setExpanded] = useState<string | null>(null);

    if (rules.length === 0) {
        return <Muted>No findings across recent scans.</Muted>;
    }
    const max = Math.max(...rules.map((r) => r.totalCount));
    return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {rules.map((r, i) => {
                const key = `${r.ruleId}::${r.category}`;
                const isOpen = expanded === key;
                const suppressed = r.totalCount - r.activeCount;
                const panelId = `sentinel-rule-${i}`;
                return (
                    <li key={key}>
                        {i > 0 && <Divider orientation={DividerOrientation.Horizontal} />}
                        {/* A disclosure row: native <button> so it is keyboard- and screen-reader
                            operable; styling is reset so the Kentico typography shows through. */}
                        <button
                            type="button"
                            onClick={() => setExpanded(isOpen ? null : key)}
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            style={{
                                width: '100%',
                                padding: `${Spacing.M} 0`,
                                background: 'transparent',
                                border: 'none',
                                textAlign: 'left',
                                cursor: 'pointer',
                                color: 'inherit',
                                font: 'inherit',
                            }}
                        >
                            <Stack spacing={Spacing.XS}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: Spacing.S, alignItems: 'center' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Spacing.XS }}>
                                        <Icon name={isOpen ? 'xp-chevron-down' : 'xp-chevron-right'} />
                                        <Code>{r.ruleId}</Code>
                                    </span>
                                    <Muted as="span">
                                        {r.activeCount} active
                                        {suppressed > 0 && ` (${suppressed} acked)`}
                                        {' · '}
                                        {r.category}
                                    </Muted>
                                </div>
                                <ProgressBar completed={Math.round((r.totalCount / max) * 100)} />
                            </Stack>
                        </button>
                        {isOpen && (
                            <div id={panelId} style={{ paddingBottom: Spacing.L }}>
                                <Stack spacing={Spacing.S}>
                                    {r.remediationTitle && (
                                        <>
                                            <strong>{r.remediationTitle}</strong>
                                            <Muted>{r.remediationSummary}</Muted>
                                        </>
                                    )}
                                    <Link
                                        href={`/admin/sentinel/scan-detail?rule=${encodeURIComponent(r.ruleId)}`}
                                        text={`View ${r.activeCount} active finding${r.activeCount === 1 ? '' : 's'} across recent scans`}
                                    />
                                </Stack>
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
};

// Relative time is friendlier than absolute for the recency cases operators actually care about.
// For anything older than a week we fall back to the locale date so the label stays informative.
const formatRelative = (iso: string): string => {
    const then = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - then.getTime();
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 1) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.round(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d ago`;
    return then.toLocaleDateString();
};
