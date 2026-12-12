import React, { useEffect, useState } from 'react';
import { usePageCommand } from '@kentico/xperience-admin-base';
import {
    Button,
    ButtonColor,
    ButtonSize,
    ButtonType,
    Card,
    Column,
    Cols,
    Divider,
    DividerOrientation,
    Icon,
    Inline,
    MenuItem,
    NotificationBarAlert,
    Row,
    Select,
    SimpleStatusSize,
    Spacing,
    Stack,
} from '@kentico/xperience-admin-components';
import { Code, EmptyState, Muted, Page, PageHeader, SeverityStatus } from '../shared/ui';

interface ScanOption {
    readonly runId: number;
    readonly label: string;
    readonly findingsCount: number;
}

interface DiffFinding {
    readonly fingerprint: string;
    readonly ruleId: string;
    readonly ruleTitle: string;
    readonly category: string;
    readonly severity: string;
    readonly message: string;
    readonly location: string | null;
}

interface DiffResponse {
    readonly resolved: ReadonlyArray<DiffFinding>;
    readonly introduced: ReadonlyArray<DiffFinding>;
    readonly stillOpen: ReadonlyArray<DiffFinding>;
    readonly message: string;
}

interface DiffClientProperties {
    readonly availableScans: ReadonlyArray<ScanOption>;
    readonly defaultBeforeRunId: number;
    readonly defaultAfterRunId: number;
}

export const DiffTemplate = (initial: DiffClientProperties) => {
    const [beforeId, setBeforeId] = useState<number>(initial.defaultBeforeRunId);
    const [afterId, setAfterId] = useState<number>(initial.defaultAfterRunId);
    const [diff, setDiff] = useState<DiffResponse | null>(null);

    // Kentico's Command<T> only exposes `execute` — track in-flight state with local useState.
    const [isPending, setIsPending] = useState(false);
    const { execute: runDiff } = usePageCommand<DiffResponse, { beforeRunId: number; afterRunId: number }>('ComputeDiff', {
        after: (r) => {
            setIsPending(false);
            if (r) setDiff(r);
        },
    });
    const execute = (args: { beforeRunId: number; afterRunId: number }) => { setIsPending(true); runDiff(args); };

    // Auto-compute on first mount so the user sees a diff without having to click — uses the
    // server's default selections (latest vs. previous). They can change the pickers after.
    useEffect(() => {
        if (initial.defaultBeforeRunId > 0 && initial.defaultAfterRunId > 0) {
            execute({ beforeRunId: initial.defaultBeforeRunId, afterRunId: initial.defaultAfterRunId });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const canCompute = beforeId > 0 && afterId > 0 && !isPending;

    if (initial.availableScans.length < 2) {
        return (
            <Page maxWidth={720}>
                <EmptyState headline="Need at least two scans to compare">
                    Run a second Sentinel scan — then come back here to diff.
                </EmptyState>
            </Page>
        );
    }

    const scanOptions = initial.availableScans.map((s) => (
        <MenuItem key={s.runId} value={String(s.runId)} primaryLabel={s.label} />
    ));

    return (
        <Page maxWidth={1200}>
            <PageHeader
                title="Compare scans"
                description='Pick two scan runs to compare. Findings are matched by fingerprint, so a finding with a minor wording drift between scans (a digit changed, a location renamed) still lines up — a "Resolved" finding really is resolved.'
            />

            <Card>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto', alignItems: 'end', gap: Spacing.L }}>
                    <Select
                        id="sentinel-diff-before"
                        label="Before"
                        value={String(beforeId)}
                        onChange={(v) => { if (v) setBeforeId(Number(v)); }}
                    >
                        {scanOptions}
                    </Select>
                    <div aria-hidden="true" style={{ paddingBottom: Spacing.S }}>
                        <Icon name="xp-arrow-right" />
                    </div>
                    <Select
                        id="sentinel-diff-after"
                        label="After"
                        value={String(afterId)}
                        onChange={(v) => { if (v) setAfterId(Number(v)); }}
                    >
                        {scanOptions}
                    </Select>
                    <Button
                        type={ButtonType.Button}
                        label={isPending ? 'Comparing…' : 'Compare'}
                        onClick={() => execute({ beforeRunId: beforeId, afterRunId: afterId })}
                        size={ButtonSize.M}
                        color={ButtonColor.Primary}
                        disabled={!canCompute}
                    />
                </div>
            </Card>

            {diff?.message && <NotificationBarAlert>{diff.message}</NotificationBarAlert>}

            {diff && !diff.message && (
                <>
                    <SummaryRow diff={diff} />
                    <Row spacing={Spacing.L}>
                        <Column cols={Cols.Col12} colsLg={Cols.Col4}>
                            <DiffColumn title="Introduced" icon="xp-plus-circle" findings={diff.introduced} emptyText="No new findings" />
                        </Column>
                        <Column cols={Cols.Col12} colsLg={Cols.Col4}>
                            <DiffColumn title="Resolved" icon="xp-check-circle" findings={diff.resolved} emptyText="No findings resolved" />
                        </Column>
                        <Column cols={Cols.Col12} colsLg={Cols.Col4}>
                            <DiffColumn title="Still open" icon="xp-minus-circle" findings={diff.stillOpen} emptyText="No carry-over findings" />
                        </Column>
                    </Row>
                </>
            )}
        </Page>
    );
};

const SummaryRow = ({ diff }: { diff: DiffResponse }) => {
    const delta = diff.introduced.length - diff.resolved.length;
    const label = delta === 0 ? 'No net change' : delta > 0 ? `+${delta} net new` : `${Math.abs(delta)} net resolved`;
    return (
        <Card headline={label}>
            <Inline spacingX={Spacing.L}>
                <span><strong>{diff.introduced.length}</strong> introduced</span>
                <span><strong>{diff.resolved.length}</strong> resolved</span>
                <span><strong>{diff.stillOpen.length}</strong> still open</span>
            </Inline>
        </Card>
    );
};

const DiffColumn = ({
    title,
    icon,
    findings,
    emptyText,
}: {
    title: string;
    icon: 'xp-plus-circle' | 'xp-check-circle' | 'xp-minus-circle';
    findings: ReadonlyArray<DiffFinding>;
    emptyText: string;
}) => (
    <Card
        fullHeight
        headline={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: Spacing.S }}>
                <Icon name={icon} />
                {title} ({findings.length})
            </span>
        }
    >
        {findings.length === 0 ? (
            <Muted>{emptyText}</Muted>
        ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 500, overflowY: 'auto' }}>
                {findings.map((f, i) => (
                    <li key={f.fingerprint}>
                        {i > 0 && <Divider orientation={DividerOrientation.Horizontal} />}
                        <div style={{ padding: `${Spacing.S} 0` }}>
                            <Stack spacing={Spacing.XS}>
                                <Inline spacingX={Spacing.S}>
                                    <SeverityStatus severity={f.severity} size={SimpleStatusSize.XS} />
                                    <strong><Code>{f.ruleId}</Code></strong>
                                </Inline>
                                <Muted>{f.message}</Muted>
                                {f.location && <Muted><Code>{f.location}</Code></Muted>}
                            </Stack>
                        </div>
                    </li>
                ))}
            </ul>
        )}
    </Card>
);
