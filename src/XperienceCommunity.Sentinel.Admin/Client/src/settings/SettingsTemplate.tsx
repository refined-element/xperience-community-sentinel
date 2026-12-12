import React, { useState } from 'react';
import { usePageCommand } from '@kentico/xperience-admin-base';
import {
    Button,
    ButtonColor,
    ButtonSize,
    ButtonType,
    Card,
    Checkbox,
    Column,
    Cols,
    Dialog,
    Input,
    Link,
    MenuItem,
    NotificationBarInfo,
    NotificationBarWarning,
    Row,
    Select,
    Spacing,
    Stack,
    SubheaderDivider,
    Switch,
    SwitchSize,
    TextArea,
    TextWithLabel,
} from '@kentico/xperience-admin-components';
import { Code, FeedbackBar, Muted, Page, PageHeader, type Feedback } from '../shared/ui';

interface RuleDto {
    readonly ruleId: string;
    readonly title: string;
    readonly category: string;
}

interface SchedulePresetDto {
    readonly intervalRaw: string;
    readonly label: string;
}

interface SettingsClientProperties {
    readonly enabled: boolean;
    readonly excludedChecks: ReadonlyArray<string>;
    readonly staleDays: number;
    readonly eventLogDays: number;
    readonly emailDigestEnabled: boolean;
    readonly emailDigestRecipients: ReadonlyArray<string>;
    readonly emailDigestSeverityThreshold: string;
    readonly emailDigestOnlyWhenThresholdFindings: boolean;
    readonly eventLogEnabled: boolean;
    readonly eventLogSeverityThreshold: string;
    readonly eventLogMaxEntriesPerScan: number;

    readonly hasOverride: boolean;
    readonly currentUserId: number;

    readonly runtimeConnectionString: string;
    readonly contactEndpoint: string;
    readonly contactIncludeContextByDefault: boolean;
    readonly scheduledTasksUrl: string;

    readonly schedulePresets: ReadonlyArray<SchedulePresetDto>;
    readonly scheduleEnabled: boolean;
    readonly scheduleState: 'enabled' | 'disabled' | 'missing';
    readonly scheduleIntervalRaw: string;
    readonly scheduleIntervalHint: string;
    readonly scheduleLastRunUtc: string | null;
    readonly scheduleNextRunUtc: string | null;

    readonly knownRules: ReadonlyArray<RuleDto>;
}

interface SaveSettingsData {
    readonly enabled: boolean;
    readonly excludedChecks: ReadonlyArray<string>;
    readonly staleDays: number;
    readonly eventLogDays: number;
    readonly eventLogEnabled: boolean;
    readonly eventLogSeverityThreshold: string;
    readonly eventLogMaxEntriesPerScan: number;
    readonly emailDigestEnabled: boolean;
    readonly emailDigestRecipients: ReadonlyArray<string>;
    readonly emailDigestSeverityThreshold: string;
    readonly emailDigestOnlyWhenThresholdFindings: boolean;
    readonly scheduleEnabled: boolean;
    readonly scheduleIntervalRaw: string;
}

interface SaveSettingsResponse {
    readonly success: boolean;
    readonly message: string;
}

const SEVERITY_OPTIONS = ['Info', 'Warning', 'Error'] as const;

export const SettingsTemplate = (initial: SettingsClientProperties) => {
    // Every field mirrors a props value. On Save we POST the full snapshot — matching the
    // "all or nothing" invariant on the server side. Local state lets the admin edit freely
    // before committing.
    const [enabled, setEnabled] = useState(initial.enabled);
    const [staleDays, setStaleDays] = useState(initial.staleDays);
    const [eventLogDays, setEventLogDays] = useState(initial.eventLogDays);

    const [eventLogEnabled, setEventLogEnabled] = useState(initial.eventLogEnabled);
    const [eventLogSeverity, setEventLogSeverity] = useState(initial.eventLogSeverityThreshold);
    const [eventLogMaxEntries, setEventLogMaxEntries] = useState(initial.eventLogMaxEntriesPerScan);

    const [emailDigestEnabled, setEmailDigestEnabled] = useState(initial.emailDigestEnabled);
    const [emailDigestRecipientsText, setEmailDigestRecipientsText] = useState(
        initial.emailDigestRecipients.join(', '),
    );
    const [emailDigestSeverity, setEmailDigestSeverity] = useState(initial.emailDigestSeverityThreshold);
    const [emailDigestOnlyWhenThreshold, setEmailDigestOnlyWhenThreshold] = useState(
        initial.emailDigestOnlyWhenThresholdFindings,
    );

    const [excludedChecks, setExcludedChecks] = useState<ReadonlyArray<string>>(initial.excludedChecks);
    const [scheduleEnabled, setScheduleEnabled] = useState(initial.scheduleEnabled);
    const [scheduleIntervalRaw, setScheduleIntervalRaw] = useState(initial.scheduleIntervalRaw);

    const [isSaving, setIsSaving] = useState(false);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [hasOverride, setHasOverride] = useState(initial.hasOverride);
    const [confirmResetOpen, setConfirmResetOpen] = useState(false);

    const { execute: saveCmd } = usePageCommand<SaveSettingsResponse, SaveSettingsData>('SaveSettings', {
        after: (r) => {
            setIsSaving(false);
            if (!r) return;
            setFeedback({ tone: r.success ? 'success' : 'error', text: r.message });
            if (r.success) {
                setHasOverride(true);
                window.setTimeout(() => setFeedback(null), 6000);
            }
        },
    });

    const { execute: resetCmd } = usePageCommand<SaveSettingsResponse>('ResetToDefaults', {
        after: (r) => {
            setIsSaving(false);
            if (!r) return;
            setFeedback({ tone: r.success ? 'success' : 'error', text: r.message });
            if (r.success) {
                setHasOverride(false);
                // Don't auto-reload — form still shows last-saved values, which is fine. Admin
                // can hard-refresh the page to see the post-reset effective values if needed.
                window.setTimeout(() => setFeedback(null), 6000);
            }
        },
    });

    const onSave = () => {
        setIsSaving(true);
        setFeedback(null);
        saveCmd({
            enabled,
            staleDays,
            eventLogDays,
            eventLogEnabled,
            eventLogSeverityThreshold: eventLogSeverity,
            eventLogMaxEntriesPerScan: eventLogMaxEntries,
            emailDigestEnabled,
            emailDigestRecipients: parseRecipients(emailDigestRecipientsText),
            emailDigestSeverityThreshold: emailDigestSeverity,
            emailDigestOnlyWhenThresholdFindings: emailDigestOnlyWhenThreshold,
            excludedChecks,
            scheduleEnabled,
            scheduleIntervalRaw,
        });
    };

    // Reset asks for confirmation first (Kentico Dialog instead of window.confirm), then runs
    // the same ResetToDefaults command as before.
    const onReset = () => setConfirmResetOpen(true);
    const confirmReset = () => {
        setConfirmResetOpen(false);
        setIsSaving(true);
        setFeedback(null);
        resetCmd();
    };

    const toggleExcludedRule = (ruleId: string) => {
        setExcludedChecks((prev) =>
            prev.includes(ruleId) ? prev.filter((r) => r !== ruleId) : [...prev, ruleId],
        );
    };

    return (
        <Page maxWidth={960}>
            <PageHeader
                title="Settings"
                description={
                    <>
                        Edit and save takes effect on the next scan — no app restart required. Locked fields (connection
                        string, contact endpoint) live only in <Code>appsettings.json</Code> / env vars for security reasons.
                    </>
                }
            />

            {hasOverride && (
                <NotificationBarInfo>
                    Override active — these values win over appsettings.json. Reset to defaults at the bottom of the page.
                </NotificationBarInfo>
            )}

            {feedback && <FeedbackBar feedback={feedback} onDismiss={() => setFeedback(null)} />}

            <Card headline="Sentinel">
                <Stack spacing={Spacing.S}>
                    <Switch
                        switchId="sentinel-enabled"
                        size={SwitchSize.L}
                        label={`Sentinel is ${enabled ? 'enabled' : 'disabled'}`}
                        value={enabled}
                        onChange={setEnabled}
                    />
                    <Muted>
                        {enabled
                            ? 'Scheduled and manual scans run normally.'
                            : 'Scheduled scans are skipped. Flip back on to re-activate.'}
                    </Muted>
                    {!enabled && (
                        <NotificationBarWarning>Sentinel is disabled. Scheduled scans will not run until it is re-enabled and saved.</NotificationBarWarning>
                    )}
                </Stack>
            </Card>

            <Card headline="Scan behavior">
                <Row spacing={Spacing.L}>
                    <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                        <NumberField id="sentinel-stale-days" label="Stale content threshold (days)" hint="Sentinel:RuntimeChecks:StaleDays" value={staleDays} onChange={setStaleDays} min={1} max={3650} />
                    </Column>
                    <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                        <NumberField id="sentinel-eventlog-days" label="Event log recency window (days)" hint="Sentinel:RuntimeChecks:EventLogDays" value={eventLogDays} onChange={setEventLogDays} min={1} max={3650} />
                    </Column>
                </Row>
            </Card>

            <Card headline="Event log mirror">
                <Stack spacing={Spacing.L}>
                    <Toggle id="sentinel-eventlog-enabled" label="Enabled" hint="Sentinel:EventLogIntegration:Enabled" value={eventLogEnabled} onChange={setEventLogEnabled} />
                    <Row spacing={Spacing.L}>
                        <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                            <SeveritySelect id="sentinel-eventlog-severity" label="Severity threshold" hint="Sentinel:EventLogIntegration:SeverityThreshold" value={eventLogSeverity} onChange={setEventLogSeverity} />
                        </Column>
                        <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                            <NumberField id="sentinel-eventlog-max" label="Max entries per scan" hint="Sentinel:EventLogIntegration:MaxEntriesPerScan" value={eventLogMaxEntries} onChange={setEventLogMaxEntries} min={0} max={10000} />
                        </Column>
                    </Row>
                </Stack>
            </Card>

            <Card headline="Email digest">
                <Stack spacing={Spacing.L}>
                    <Toggle id="sentinel-digest-enabled" label="Enabled" hint="Sentinel:EmailDigest:Enabled" value={emailDigestEnabled} onChange={setEmailDigestEnabled} />
                    <TextArea
                        id="sentinel-digest-recipients"
                        label="Recipients"
                        explanationText="Comma- or newline-separated email addresses"
                        value={emailDigestRecipientsText}
                        onChange={(e) => setEmailDigestRecipientsText(e.target.value)}
                        minRows={3}
                        placeholder="ops@example.com, alerts@example.com"
                    />
                    <SeveritySelect id="sentinel-digest-severity" label="Severity threshold" hint="Sentinel:EmailDigest:SeverityThreshold" value={emailDigestSeverity} onChange={setEmailDigestSeverity} />
                    <Toggle
                        id="sentinel-digest-only-threshold"
                        label="Only send when findings ≥ threshold"
                        hint="Sentinel:EmailDigest:OnlyWhenThresholdFindings"
                        value={emailDigestOnlyWhenThreshold}
                        onChange={setEmailDigestOnlyWhenThreshold}
                    />
                </Stack>
            </Card>

            <Card headline="Scan cadence">
                <Stack spacing={Spacing.L}>
                    <Toggle id="sentinel-schedule-enabled" label="Enabled" hint="Runs automatically on the cadence below" value={scheduleEnabled} onChange={setScheduleEnabled} />
                    <SchedulePresetSelect value={scheduleIntervalRaw} onChange={setScheduleIntervalRaw} presets={initial.schedulePresets} />
                    <Muted>
                        Status: <strong>{initial.scheduleState}</strong>
                        {initial.scheduleState === 'missing' && ' — Save below to create the default row, or create one manually in Scheduled tasks.'}
                        {initial.scheduleLastRunUtc && <> · last run {new Date(initial.scheduleLastRunUtc).toLocaleString()}</>}
                        {initial.scheduleNextRunUtc && <> · next run {new Date(initial.scheduleNextRunUtc).toLocaleString()}</>}
                        {' · '}
                        <Link href={initial.scheduledTasksUrl} text="Edit in Scheduled tasks" />
                    </Muted>
                </Stack>
            </Card>

            <Card headline="Excluded checks" description="Check the rules you want Sentinel to skip. Source: Sentinel:Checks:Excluded.">
                <ExcludedChecksList knownRules={initial.knownRules} excluded={excludedChecks} onToggle={toggleExcludedRule} />
            </Card>

            <div style={{ display: 'flex', gap: Spacing.M, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <Button
                    type={ButtonType.Button}
                    label={isSaving ? 'Saving…' : 'Save settings'}
                    size={ButtonSize.M}
                    color={ButtonColor.Primary}
                    disabled={isSaving}
                    onClick={onSave}
                />
                {hasOverride && (
                    <Button
                        type={ButtonType.Button}
                        label="Reset to appsettings defaults"
                        size={ButtonSize.M}
                        color={ButtonColor.Secondary}
                        disabled={isSaving}
                        onClick={onReset}
                    />
                )}
            </div>

            <ReadOnlySettings
                runtimeConnectionString={initial.runtimeConnectionString}
                contactEndpoint={initial.contactEndpoint}
                contactIncludeContextByDefault={initial.contactIncludeContextByDefault}
            />

            <Dialog
                isOpen={confirmResetOpen}
                headline="Reset to appsettings defaults?"
                isDismissable
                onClose={() => setConfirmResetOpen(false)}
                headerCloseButton={{ tooltipText: 'Close' }}
                confirmAction={{ label: 'Reset', destructive: true, onClick: confirmReset }}
                cancelAction={{ label: 'Cancel', onClick: () => setConfirmResetOpen(false) }}
            >
                Clear the override and revert to appsettings values? Next scan will use the file-layer config.
            </Dialog>
        </Page>
    );
};

// Parse a free-form "emails" field into a clean list: splits on commas/newlines, trims,
// drops blanks. Validation lives server-side (MailAddress.TryCreate); we just prep the array.
const parseRecipients = (raw: string): string[] =>
    raw
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

// Toggle settings render as a labelled Kentico Switch with the config key underneath, so an
// operator can map each control to its appsettings path.
const Toggle = ({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) => (
    <Stack spacing={Spacing.XS}>
        <Switch switchId={id} size={SwitchSize.M} label={label} value={value} onChange={onChange} />
        <Muted><Code>{hint}</Code></Muted>
    </Stack>
);

const NumberField = ({
    id,
    label,
    hint,
    value,
    onChange,
    min,
    max,
}: {
    id: string;
    label: string;
    hint: string;
    value: number;
    onChange: (v: number) => void;
    min: number;
    max: number;
}) => (
    <Input
        id={id}
        type="number"
        label={label}
        explanationText={hint}
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
    />
);

const SeveritySelect = ({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void }) => (
    <Select id={id} label={label} explanationText={hint} value={value} onChange={(v) => { if (v) onChange(v); }}>
        {SEVERITY_OPTIONS.map((s) => (
            <MenuItem key={s} value={s} primaryLabel={s} />
        ))}
    </Select>
);

const SchedulePresetSelect = ({
    value,
    onChange,
    presets,
}: {
    value: string;
    onChange: (v: string) => void;
    presets: ReadonlyArray<SchedulePresetDto>;
}) => {
    // Three shapes this select has to handle without ambiguity between "what the select
    // shows" and "what's in state":
    //   1. Value matches a preset → render the preset list, that option selected
    //   2. Value is a custom DB cadence (hand-tuned in Scheduled Tasks) → pin a "Custom: X"
    //      option so Save preserves it rather than clobbering the user's hand-tune
    //   3. Value is empty (no task row yet) → show a "Keep current / pick a cadence"
    //      placeholder. Server-side empty means "don't change the cadence" — and since there's
    //      no row yet, Save will create one using the daily default (see TryApplySchedulePreset).
    const isCustom = !!value && !presets.some((p) => p.intervalRaw === value);
    return (
        <Select
            id="sentinel-schedule-cadence"
            label="Cadence"
            explanationText="Kentico scheduled task interval"
            placeholder="Keep current / pick a cadence…"
            value={value}
            onChange={(v) => onChange(v ?? '')}
        >
            {isCustom && <MenuItem value={value} primaryLabel={`Custom: ${value}`} />}
            {presets.map((p) => (
                <MenuItem key={p.intervalRaw} value={p.intervalRaw} primaryLabel={p.label} />
            ))}
        </Select>
    );
};

const ExcludedChecksList = ({
    knownRules,
    excluded,
    onToggle,
}: {
    knownRules: ReadonlyArray<RuleDto>;
    excluded: ReadonlyArray<string>;
    onToggle: (ruleId: string) => void;
}) => {
    // Group by category so the admin scans a familiar hierarchy (Configuration / Content Model /
    // Dependencies / Observability / Versioning) rather than a flat list of cryptic IDs.
    const byCategory = knownRules.reduce<Record<string, RuleDto[]>>((acc, r) => {
        (acc[r.category] ??= []).push(r);
        return acc;
    }, {});
    return (
        <Row spacing={Spacing.L}>
            {Object.entries(byCategory).map(([cat, rules]) => (
                <Column key={cat} cols={Cols.Col12} colsMd={Cols.Col6}>
                    <Stack spacing={Spacing.S}>
                        <SubheaderDivider text={cat} />
                        {rules.map((r) => (
                            <Checkbox
                                key={r.ruleId}
                                label={`${r.ruleId} — ${r.title}`}
                                checked={excluded.includes(r.ruleId)}
                                onChange={() => onToggle(r.ruleId)}
                            />
                        ))}
                    </Stack>
                </Column>
            ))}
        </Row>
    );
};

const ReadOnlySettings = ({
    runtimeConnectionString,
    contactEndpoint,
    contactIncludeContextByDefault,
}: {
    runtimeConnectionString: string;
    contactEndpoint: string;
    contactIncludeContextByDefault: boolean;
}) => (
    <Card
        headline="Locked settings (config-file only)"
        footer={
            <Muted>
                Edit these in <Code>appsettings.json</Code> → key path <Code>Sentinel:RuntimeChecks:ConnectionString</Code> /{' '}
                <Code>Sentinel:Contact:Endpoint</Code>.
            </Muted>
        }
    >
        <Stack spacing={Spacing.L}>
            <TextWithLabel label="Runtime connection string">
                <Stack spacing={Spacing.XS}>
                    <Code>{runtimeConnectionString}</Code>
                    <Muted>Editing this from the admin UI would be a privilege-escalation vector.</Muted>
                </Stack>
            </TextWithLabel>
            <TextWithLabel label="Contact endpoint">
                <Stack spacing={Spacing.XS}>
                    <span>
                        <Code>{contactEndpoint}</Code>, include context by default: <Code>{contactIncludeContextByDefault ? 'yes' : 'no'}</Code>
                    </span>
                    <Muted>Changing mid-flight breaks outstanding quote submissions.</Muted>
                </Stack>
            </TextWithLabel>
        </Stack>
    </Card>
);
