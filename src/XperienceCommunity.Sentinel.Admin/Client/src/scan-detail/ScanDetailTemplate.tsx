import React, { useMemo, useState } from 'react';
import { usePageCommand } from '@kentico/xperience-admin-base';
import {
    Box,
    Button,
    ButtonColor,
    ButtonSize,
    ButtonType,
    Callout,
    CalloutPlacementType,
    CalloutType,
    Card,
    Checkbox,
    Colors,
    Column,
    Cols,
    Divider,
    DividerOrientation,
    InfoCard,
    Inline,
    Input,
    LayoutAlignment,
    MenuItem,
    NameToggleButtons,
    NotificationBarInfo,
    Paper,
    PaperElevation,
    Row,
    Select,
    Spacing,
    Stack,
    StickyHeader,
    Tag,
    TextWithLabel,
} from '@kentico/xperience-admin-components';
import { Code, EmptyState, Muted, Page, PageHeader, SeverityStatus } from '../shared/ui';

interface ScanOption {
    readonly runId: number;
    readonly label: string;
    readonly findingsCount: number;
}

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

interface FindingDetail {
    readonly findingId: number;
    readonly fingerprint: string;
    readonly ruleId: string;
    readonly ruleTitle: string;
    readonly category: string;
    readonly severity: string;
    readonly message: string;
    readonly location: string | null;
    readonly remediation: string | null;
    readonly quoteEligible: boolean;
    readonly ackState: string;
    readonly snoozeUntilUtc: string | null;
    readonly ackNote: string | null;
    readonly remediationTitle: string | null;
    readonly remediationSummary: string | null;
    readonly remediationSteps: string | null;
    readonly scanOccurrences: number;
    readonly firstSeenUtc: string | null;
}

interface ScanDetail {
    readonly run: ScanSummary | null;
    readonly findings: ReadonlyArray<FindingDetail>;
}

interface ScanDetailClientProperties {
    readonly availableScans: ReadonlyArray<ScanOption>;
    readonly detail: ScanDetail;
    readonly currentUserId: number;
}

interface ScanDetailResponse {
    readonly detail: ScanDetail;
}

interface AckMutationResponse {
    readonly success: boolean;
    readonly message: string;
    readonly fingerprint: string;
    readonly newState: string;
    readonly snoozeUntilUtc: string | null;
    readonly note: string | null;
}

interface BulkAckUpdate {
    readonly fingerprint: string;
    readonly newState: string;
    readonly snoozeUntilUtc: string | null;
    readonly note: string | null;
}

interface BulkAckResponse {
    readonly success: boolean;
    readonly message: string;
    readonly affectedCount: number;
    readonly requestedCount: number;
    readonly updates: ReadonlyArray<BulkAckUpdate>;
}

interface ExportFindingsResponse {
    readonly success: boolean;
    readonly message: string;
    readonly content: string;
    readonly mimeType: string;
    readonly fileName: string;
}

export const ScanDetailTemplate = (initial: ScanDetailClientProperties) => {
    const [detail, setDetail] = useState<ScanDetail>(initial.detail);
    const [selectedRunId, setSelectedRunId] = useState<number | null>(initial.detail.run?.runId ?? null);
    const [ackStates, setAckStates] = useState<Record<string, { ackState: string; snoozeUntilUtc: string | null; ackNote: string | null }>>(() =>
        Object.fromEntries(
            initial.detail.findings.map((f) => [
                f.fingerprint,
                { ackState: f.ackState, snoozeUntilUtc: f.snoozeUntilUtc, ackNote: f.ackNote },
            ]),
        ),
    );
    const [filter, setFilter] = useState<'all' | 'active' | 'acked' | 'snoozed'>('active');
    const [feedback, setFeedback] = useState<string | null>(null);
    // Free-text search across rule ID / category / message / location. Seeded from the
    // `?rule=` query param so Dashboard top-rule clicks deep-link into the filtered view.
    const [search, setSearch] = useState<string>(() => {
        if (typeof window === 'undefined') return '';
        const params = new URLSearchParams(window.location.search);
        return params.get('rule')?.trim() ?? '';
    });

    // Kentico's Command<T> only exposes `execute` — track in-flight state locally.
    const [isLoading, setIsLoading] = useState(false);
    const { execute: loadScanCmd } = usePageCommand<ScanDetailResponse, { runId: number }>('LoadScanDetail', {
        after: (r) => {
            setIsLoading(false);
            if (r?.detail) {
                setDetail(r.detail);
                setAckStates(
                    Object.fromEntries(
                        r.detail.findings.map((f) => [
                            f.fingerprint,
                            { ackState: f.ackState, snoozeUntilUtc: f.snoozeUntilUtc, ackNote: f.ackNote },
                        ]),
                    ),
                );
                setFeedback(null);
            }
        },
    });

    const { execute: mutateAck } = usePageCommand<AckMutationResponse, { fingerprint: string; action: string; snoozeUntilUtc?: string; note?: string }>('SetAckState', {
        after: (r) => {
            if (r?.success) {
                setAckStates((prev) => ({
                    ...prev,
                    [r.fingerprint]: { ackState: r.newState, snoozeUntilUtc: r.snoozeUntilUtc, ackNote: r.note },
                }));
                setFeedback(`${r.newState === 'Active' ? 'Revoked' : r.newState === 'Acknowledged' ? 'Acknowledged' : 'Snoozed'} finding.`);
                window.setTimeout(() => setFeedback(null), 3000);
            } else if (r) {
                setFeedback(r.message || 'Ack update failed.');
            }
        },
    });

    // Selected-fingerprint set drives the bulk-action bar. Stored as Set for O(1) toggle/check
    // across the findings list; cleared after every successful bulk mutation so the admin
    // doesn't accidentally re-mutate the same set.
    const [selected, setSelected] = useState<Set<string>>(new Set());

    const { execute: bulkCmd } = usePageCommand<BulkAckResponse, { fingerprints: string[]; action: string; snoozeUntilUtc?: string; note?: string }>('SetAckStateMany', {
        after: (r) => {
            if (!r) return;
            if (r.success) {
                setAckStates((prev) => {
                    const next = { ...prev };
                    for (const u of r.updates) {
                        next[u.fingerprint] = {
                            ackState: u.newState,
                            snoozeUntilUtc: u.snoozeUntilUtc,
                            ackNote: u.note,
                        };
                    }
                    return next;
                });
                setSelected(new Set());
            }
            setFeedback(r.message);
            window.setTimeout(() => setFeedback(null), 4000);
        },
    });

    const loadScan = (args: { runId: number }) => { setIsLoading(true); loadScanCmd(args); };

    const { execute: exportCmd } = usePageCommand<ExportFindingsResponse, { runId: number; format: string }>('ExportFindings', {
        after: (r) => {
            if (!r?.success) {
                setFeedback(r?.message || 'Export failed.');
                window.setTimeout(() => setFeedback(null), 4000);
                return;
            }
            // Create a blob + transient anchor to trigger the browser's Save-As flow. Revoking
            // the object URL on the next tick avoids leaking memory while guaranteeing the
            // download has been handed off to the browser's download manager.
            const blob = new Blob([r.content], { type: r.mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = r.fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 0);
            setFeedback(r.message);
            window.setTimeout(() => setFeedback(null), 4000);
        },
    });

    const onExport = (format: 'csv' | 'json') => {
        if (selectedRunId == null) return;
        exportCmd({ runId: selectedRunId, format });
    };

    const onScanChange = (runId: number) => {
        // Drop any pending selection + feedback — the findings we're about to load are a
        // different set, and mutating "hidden" fingerprints the user can no longer see is a
        // real footgun. Better UX to make the admin re-select in the new scan deliberately.
        setSelected(new Set());
        setFeedback(null);
        setSelectedRunId(runId);
        loadScan({ runId });
    };

    const visibleFindings = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return detail.findings.filter((f) => {
            // State filter first — cheap O(1) check, usually eliminates the majority of rows.
            const state = ackStates[f.fingerprint]?.ackState ?? f.ackState;
            if (filter === 'active' && state !== 'Active') return false;
            if (filter === 'acked' && state !== 'Acknowledged') return false;
            if (filter === 'snoozed' && state !== 'Snoozed') return false;
            // Search is secondary; only does a scan when a needle is set.
            if (needle.length === 0) return true;
            return (
                f.ruleId.toLowerCase().includes(needle) ||
                f.category.toLowerCase().includes(needle) ||
                f.message.toLowerCase().includes(needle) ||
                (f.location ?? '').toLowerCase().includes(needle) ||
                f.ruleTitle.toLowerCase().includes(needle)
            );
        });
    }, [detail.findings, ackStates, filter, search]);

    const byCategory = useMemo(() => {
        const grouped = new Map<string, FindingDetail[]>();
        for (const f of visibleFindings) {
            const arr = grouped.get(f.category) ?? [];
            arr.push(f);
            grouped.set(f.category, arr);
        }
        return Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [visibleFindings]);

    if (initial.availableScans.length === 0) {
        return (
            <Page maxWidth={720}>
                <EmptyState headline="No scans recorded">Run Sentinel at least once to populate the detail view.</EmptyState>
            </Page>
        );
    }

    const countIn = (state: string) => detail.findings.filter((f) => (ackStates[f.fingerprint]?.ackState ?? f.ackState) === state).length;

    return (
        <Page maxWidth={1200}>
            <PageHeader
                title="Scan detail"
                description={detail.run
                    ? `#${detail.run.runId} · ${new Date(detail.run.startedAt).toLocaleString()} · ${detail.run.trigger} · ${detail.run.durationSeconds.toFixed(1)}s`
                    : undefined}
                actions={
                    <>
                        <Button
                            type={ButtonType.Button}
                            label="Export CSV"
                            icon="xp-arrow-down"
                            size={ButtonSize.S}
                            color={ButtonColor.Secondary}
                            disabled={selectedRunId == null}
                            onClick={() => onExport('csv')}
                        />
                        <Button
                            type={ButtonType.Button}
                            label="Export JSON"
                            icon="xp-arrow-down"
                            size={ButtonSize.S}
                            color={ButtonColor.Secondary}
                            disabled={selectedRunId == null}
                            onClick={() => onExport('json')}
                        />
                    </>
                }
            />

            <Card>
                <Row spacing={Spacing.L} alignY={LayoutAlignment.End}>
                    <Column cols={Cols.Col12} colsMd={Cols.Col6}>
                        <Select
                            id="sentinel-scan-picker"
                            label="Scan"
                            value={selectedRunId == null ? '' : String(selectedRunId)}
                            disabled={isLoading}
                            onChange={(v) => { if (v) onScanChange(Number(v)); }}
                        >
                            {initial.availableScans.map((s) => (
                                <MenuItem key={s.runId} value={String(s.runId)} primaryLabel={s.label} />
                            ))}
                        </Select>
                    </Column>
                    <Column cols={Cols.Col12} colsMd={Cols.Col6}>
                        <Input
                            id="sentinel-scan-search"
                            label="Search findings"
                            placeholder="Search rule / category / message…"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </Column>
                </Row>
            </Card>

            {feedback && <NotificationBarInfo onDismiss={() => setFeedback(null)}>{feedback}</NotificationBarInfo>}

            {detail.run && <ScanHeader run={detail.run} />}

            <NameToggleButtons
                selectedItemId={filter}
                onChange={(id) => setFilter(id as 'all' | 'active' | 'acked' | 'snoozed')}
                items={[
                    { id: 'active', label: `Active (${countIn('Active')})` },
                    { id: 'acked', label: `Acknowledged (${countIn('Acknowledged')})` },
                    { id: 'snoozed', label: `Snoozed (${countIn('Snoozed')})` },
                    { id: 'all', label: `All (${detail.findings.length})` },
                ]}
            />

            <BulkActionBar
                selected={selected}
                visibleFingerprints={visibleFindings.map((f) => f.fingerprint)}
                onToggleAll={(allVisible) => {
                    // Select-all toggles the entire visible set; clicking again clears it. Keeps
                    // the UX predictable even when the filter tabs change what "visible" means.
                    setSelected((prev) => {
                        const allSelected = allVisible.every((fp) => prev.has(fp));
                        if (allSelected) {
                            const next = new Set(prev);
                            for (const fp of allVisible) next.delete(fp);
                            return next;
                        }
                        return new Set([...prev, ...allVisible]);
                    });
                }}
                onClear={() => setSelected(new Set())}
                onBulk={(action, payload) => bulkCmd({ fingerprints: Array.from(selected), action, ...(payload ?? {}) })}
            />

            {byCategory.length === 0 ? (
                <EmptyState headline="Nothing to show">No findings match the current filter.</EmptyState>
            ) : (
                byCategory.map(([category, items]) => (
                    <CategorySection
                        key={category}
                        category={category}
                        findings={items}
                        ackStates={ackStates}
                        selected={selected}
                        onToggleSelect={(fp) => setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(fp)) next.delete(fp); else next.add(fp);
                            return next;
                        })}
                        onToggleCategory={(fps) => setSelected((prev) => {
                            const allSelected = fps.every((fp) => prev.has(fp));
                            const next = new Set(prev);
                            if (allSelected) {
                                for (const fp of fps) next.delete(fp);
                            } else {
                                for (const fp of fps) next.add(fp);
                            }
                            return next;
                        })}
                        onMutate={(payload) => mutateAck(payload)}
                    />
                ))
            )}
        </Page>
    );
};

const SNOOZE_OPTIONS = [1, 7, 30, 90] as const;

const SnoozeSelect = ({ id, value, onChange }: { id: string; value: number; onChange: (days: number) => void }) => (
    <Select id={id} label="Snooze for" value={String(value)} onChange={(v) => { if (v) onChange(Number(v)); }}>
        {SNOOZE_OPTIONS.map((d) => (
            <MenuItem key={d} value={String(d)} primaryLabel={`${d} day${d === 1 ? '' : 's'}`} />
        ))}
    </Select>
);

const BulkActionBar = ({
    selected,
    visibleFingerprints,
    onToggleAll,
    onClear,
    onBulk,
}: {
    selected: Set<string>;
    visibleFingerprints: string[];
    onToggleAll: (visible: string[]) => void;
    onClear: () => void;
    onBulk: (action: 'acknowledge' | 'snooze' | 'revoke', payload?: { snoozeUntilUtc?: string; note?: string }) => void;
}) => {
    const [noteDraft, setNoteDraft] = useState('');
    const [snoozeOpen, setSnoozeOpen] = useState(false);
    const [snoozeDays, setSnoozeDays] = useState(7);

    const allVisibleSelected = visibleFingerprints.length > 0 && visibleFingerprints.every((fp) => selected.has(fp));
    const someVisibleSelected = !allVisibleSelected && visibleFingerprints.some((fp) => selected.has(fp));
    const count = selected.size;

    // Sticky so the bulk actions stay reachable while scrolling a long findings list. Kentico's
    // StickyHeader + Paper give it the admin's own sticky-bar look.
    return (
        <StickyHeader>
            <Paper elevation={count > 0 ? PaperElevation.M : PaperElevation.XS}>
                <Box spacingX={Spacing.L} spacingY={Spacing.M}>
                    <Stack spacing={Spacing.M}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: Spacing.M, flexWrap: 'wrap' }}>
                            <Checkbox
                                label={count > 0 ? `${count} selected` : 'Select all visible'}
                                disabled={visibleFingerprints.length === 0}
                                checked={allVisibleSelected}
                                indetermined={someVisibleSelected}
                                onChange={() => onToggleAll(visibleFingerprints)}
                            />
                            {count > 0 && (
                                <>
                                    <div style={{ flex: '1 1 240px', minWidth: 200 }}>
                                        <Input
                                            id="sentinel-bulk-note"
                                            label="Note for all selected (optional)"
                                            placeholder="Optional note (applied to all)"
                                            value={noteDraft}
                                            onChange={(e) => setNoteDraft(e.target.value)}
                                        />
                                    </div>
                                    <Button
                                        type={ButtonType.Button}
                                        label="Acknowledge"
                                        size={ButtonSize.S}
                                        color={ButtonColor.Primary}
                                        onClick={() => onBulk('acknowledge', { note: noteDraft.trim() || undefined })}
                                    />
                                    <Button
                                        type={ButtonType.Button}
                                        label={snoozeOpen ? 'Cancel snooze' : 'Snooze…'}
                                        size={ButtonSize.S}
                                        color={ButtonColor.Secondary}
                                        onClick={() => setSnoozeOpen(!snoozeOpen)}
                                    />
                                    <Button
                                        type={ButtonType.Button}
                                        label="Revoke"
                                        size={ButtonSize.S}
                                        color={ButtonColor.Secondary}
                                        onClick={() => onBulk('revoke')}
                                    />
                                    <Button
                                        type={ButtonType.Button}
                                        label="Clear selection"
                                        size={ButtonSize.S}
                                        color={ButtonColor.Tertiary}
                                        onClick={() => { onClear(); setNoteDraft(''); setSnoozeOpen(false); }}
                                    />
                                </>
                            )}
                        </div>
                        {count > 0 && snoozeOpen && (
                            <>
                                <Divider orientation={DividerOrientation.Horizontal} />
                                <div style={{ display: 'flex', gap: Spacing.M, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                    <div style={{ width: 200 }}>
                                        <SnoozeSelect id="sentinel-bulk-snooze" value={snoozeDays} onChange={setSnoozeDays} />
                                    </div>
                                    <Button
                                        type={ButtonType.Button}
                                        label={`Snooze all ${count} for ${snoozeDays}d`}
                                        size={ButtonSize.S}
                                        color={ButtonColor.Primary}
                                        onClick={() => {
                                            const until = new Date();
                                            until.setUTCDate(until.getUTCDate() + snoozeDays);
                                            onBulk('snooze', { snoozeUntilUtc: until.toISOString(), note: noteDraft.trim() || undefined });
                                            setSnoozeOpen(false);
                                        }}
                                    />
                                </div>
                            </>
                        )}
                    </Stack>
                </Box>
            </Paper>
        </StickyHeader>
    );
};

const ScanHeader = ({ run }: { run: ScanSummary }) => {
    const tiles = [
        { caption: 'Total', value: run.totalFindings, tooltip: 'All findings in this scan.' },
        { caption: 'Errors', value: run.errorCount, tooltip: 'Findings with Error severity.' },
        { caption: 'Warnings', value: run.warningCount, tooltip: 'Findings with Warning severity.' },
        { caption: 'Info', value: run.infoCount, tooltip: 'Findings with Info severity.' },
    ];
    return (
        <Row spacing={Spacing.L}>
            {tiles.map((t) => (
                <Column key={t.caption} cols={Cols.Col12} colsSm={Cols.Col6} colsLg={Cols.Col3}>
                    <InfoCard
                        caption={t.caption}
                        tooltip={t.tooltip}
                        text={t.value.toLocaleString()}
                        details={t.caption === 'Total' ? `Scan #${run.runId}` : `${run.totalFindings > 0 ? Math.round((t.value / run.totalFindings) * 100) : 0}% of all findings`}
                    />
                </Column>
            ))}
        </Row>
    );
};

const CategorySection = ({
    category,
    findings,
    ackStates,
    selected,
    onToggleSelect,
    onToggleCategory,
    onMutate,
}: {
    category: string;
    findings: FindingDetail[];
    ackStates: Record<string, { ackState: string; snoozeUntilUtc: string | null; ackNote: string | null }>;
    selected: Set<string>;
    onToggleSelect: (fingerprint: string) => void;
    onToggleCategory: (fingerprints: string[]) => void;
    onMutate: (data: { fingerprint: string; action: string; snoozeUntilUtc?: string; note?: string }) => void;
}) => {
    const categoryFingerprints = findings.map((f) => f.fingerprint);
    const allCategorySelected = categoryFingerprints.length > 0 && categoryFingerprints.every((fp) => selected.has(fp));
    const someCategorySelected = !allCategorySelected && categoryFingerprints.some((fp) => selected.has(fp));

    return (
        <Card
            headline={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: Spacing.M }}>
                    <Checkbox
                        aria-label={`Select all findings in ${category}`}
                        checked={allCategorySelected}
                        indetermined={someCategorySelected}
                        onChange={() => onToggleCategory(categoryFingerprints)}
                    />
                    {category} ({findings.length})
                </span>
            }
        >
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {findings.map((f, i) => {
                    const currentAck = ackStates[f.fingerprint]?.ackState ?? f.ackState;
                    return (
                        <li key={f.findingId}>
                            {i > 0 && <Divider orientation={DividerOrientation.Horizontal} />}
                            <FindingRow
                                finding={f}
                                ackState={currentAck}
                                snoozeUntil={ackStates[f.fingerprint]?.snoozeUntilUtc ?? f.snoozeUntilUtc}
                                isSelected={selected.has(f.fingerprint)}
                                onToggleSelect={() => onToggleSelect(f.fingerprint)}
                                onMutate={onMutate}
                            />
                        </li>
                    );
                })}
            </ul>
        </Card>
    );
};

const FindingRow = ({
    finding,
    ackState,
    snoozeUntil,
    isSelected,
    onToggleSelect,
    onMutate,
}: {
    finding: FindingDetail;
    ackState: string;
    snoozeUntil: string | null;
    isSelected: boolean;
    onToggleSelect: () => void;
    onMutate: (data: { fingerprint: string; action: string; snoozeUntilUtc?: string; note?: string }) => void;
}) => {
    const [expanded, setExpanded] = useState(false);

    return (
        <div style={{ padding: `${Spacing.M} 0`, background: isSelected ? Colors.BackgroundSelected : undefined }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto auto 1fr auto', gap: Spacing.M, alignItems: 'start' }}>
                <Checkbox
                    aria-label={`Select finding ${finding.ruleId}`}
                    checked={isSelected}
                    onChange={onToggleSelect}
                />
                <SeverityStatus severity={finding.severity} />
                <Stack spacing={Spacing.XS}>
                    <Inline spacingX={Spacing.S}>
                        <strong><Code>{finding.ruleId}</Code></strong>
                        <span>{finding.ruleTitle}</span>
                        <AckTag state={ackState} until={snoozeUntil} />
                        <AgeTag scanCount={finding.scanOccurrences} firstSeenUtc={finding.firstSeenUtc} />
                    </Inline>
                    <Muted>{finding.message}</Muted>
                    {finding.location && <Muted><Code>{finding.location}</Code></Muted>}
                    {(finding.remediation || finding.remediationTitle) && (
                        <div>
                            <Button
                                type={ButtonType.Button}
                                label={`${expanded ? 'Hide' : 'Show'} remediation`}
                                trailingIcon={expanded ? 'xp-chevron-down' : 'xp-chevron-right'}
                                size={ButtonSize.XS}
                                color={ButtonColor.Tertiary}
                                onClick={() => setExpanded(!expanded)}
                            />
                        </div>
                    )}
                </Stack>
                <AckActions fingerprint={finding.fingerprint} ruleId={finding.ruleId} ackState={ackState} onMutate={onMutate} />
            </div>
            {expanded && (
                <div style={{ marginTop: Spacing.M }}>
                    <Callout type={CalloutType.QuickTip} placement={CalloutPlacementType.OnPaper} headline={finding.remediationTitle ?? undefined} subheadline="Remediation" maxWidth="100%">
                        <Stack spacing={Spacing.S}>
                            {finding.remediationSummary && <div>{finding.remediationSummary}</div>}
                            {finding.remediationSteps && <TextWithLabel label="Steps" value={finding.remediationSteps} />}
                            {finding.remediation && <TextWithLabel label="From scan" value={finding.remediation} />}
                        </Stack>
                    </Callout>
                </div>
            )}
        </div>
    );
};

// Kentico Tag chips for triage state. Text carries the meaning ("Acknowledged", "Snoozed until …",
// "New", "3× · 2w old"); tag colours are the admin's own tag palette.
const AckTag = ({ state, until }: { state: string; until: string | null }) => {
    if (state === 'Active') return null;
    const isSnooze = state === 'Snoozed';
    return (
        <Tag
            label={isSnooze && until ? `Snoozed until ${new Date(until).toLocaleDateString()}` : isSnooze ? 'Snoozed' : 'Acknowledged'}
            background={{ color: isSnooze ? Colors.BackgroundTagYellow : Colors.BackgroundTagSkyBlue }}
            readOnly
        />
    );
};

// "New" vs "seen in N scans, first X ago" triage chip. Operator values: NEW = fresh regression,
// worth investigating; long-running = known/accepted debt, ack candidate.
const AgeTag = ({ scanCount, firstSeenUtc }: { scanCount: number; firstSeenUtc: string | null }) => {
    if (scanCount <= 1 || !firstSeenUtc) {
        return <Tag label="New" tooltipText="First appeared in this scan" background={{ color: Colors.BackgroundTagNeonGreen }} readOnly />;
    }
    const firstSeen = new Date(firstSeenUtc);
    const days = Math.max(1, Math.round((Date.now() - firstSeen.getTime()) / (1000 * 60 * 60 * 24)));
    const age = days < 7 ? `${days}d` : days < 30 ? `${Math.round(days / 7)}w` : days < 365 ? `${Math.round(days / 30)}mo` : `${Math.round(days / 365)}y`;
    return (
        <Tag
            label={`${scanCount}× · ${age} old`}
            tooltipText={`Seen in ${scanCount} scans, first detected ${firstSeen.toLocaleDateString()}`}
            background={{ color: Colors.BackgroundTagGrey }}
            readOnly
        />
    );
};

const AckActions = ({
    fingerprint,
    ruleId,
    ackState,
    onMutate,
}: {
    fingerprint: string;
    ruleId: string;
    ackState: string;
    onMutate: (data: { fingerprint: string; action: string; snoozeUntilUtc?: string; note?: string }) => void;
}) => {
    // Inline duration select + single "Snooze Xd" button. Picking a different duration changes
    // both state AND the button label in the same update — when they click, they submit
    // whatever the select says.
    const [snoozeDays, setSnoozeDays] = useState(7);
    const [note, setNote] = useState('');

    if (ackState !== 'Active') {
        return (
            <Button
                type={ButtonType.Button}
                label="Revoke"
                size={ButtonSize.S}
                color={ButtonColor.Secondary}
                onClick={() => onMutate({ fingerprint, action: 'revoke' })}
            />
        );
    }

    const submitSnooze = () => {
        const until = new Date();
        until.setUTCDate(until.getUTCDate() + snoozeDays);
        onMutate({
            fingerprint,
            action: 'snooze',
            snoozeUntilUtc: until.toISOString(),
            note: note.trim() || undefined,
        });
        setNote('');
    };

    return (
        <div style={{ width: 280 }}>
            <Stack spacing={Spacing.S}>
                <Button
                    type={ButtonType.Button}
                    label="Acknowledge"
                    size={ButtonSize.S}
                    color={ButtonColor.Secondary}
                    fillContainer
                    onClick={() => onMutate({ fingerprint, action: 'acknowledge', note: note.trim() || undefined })}
                />
                <div style={{ display: 'flex', gap: Spacing.S, alignItems: 'flex-end' }}>
                    <div style={{ flex: 1 }}>
                        <SnoozeSelect id={`sentinel-snooze-${fingerprint}`} value={snoozeDays} onChange={setSnoozeDays} />
                    </div>
                    <Button
                        type={ButtonType.Button}
                        label={`Snooze ${snoozeDays}d`}
                        size={ButtonSize.S}
                        color={ButtonColor.Secondary}
                        onClick={submitSnooze}
                    />
                </div>
                <Input
                    id={`sentinel-note-${fingerprint}`}
                    label="Note (optional)"
                    placeholder="Optional note (applied to this action)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                />
            </Stack>
        </div>
    );
};
