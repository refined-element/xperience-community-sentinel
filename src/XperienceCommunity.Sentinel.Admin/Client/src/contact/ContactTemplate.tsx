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
    Input,
    MenuItem,
    NotificationBarAlert,
    NotificationBarInfo,
    Row,
    Select,
    Spacing,
    Stack,
    TextArea,
} from '@kentico/xperience-admin-components';
import { Code, EmptyState, Muted, Page, PageHeader } from '../shared/ui';

// Contact form → Refined Element quote intake. Payload mirrors
// SentinelContactPage.ContactSubmitData on the C# side; keep in sync on changes.

interface ScanOption {
    readonly runId: number;
    readonly label: string;
    readonly findingsCount: number;
}

interface ContactClientProperties {
    readonly availableScans: ReadonlyArray<ScanOption>;
    readonly defaultIncludeContext: boolean;
    readonly prefilledEmail: string;
    readonly contactEndpoint: string;
}

interface SubmitData {
    readonly scanRunId: number;
    readonly contactEmail: string;
    readonly contactName: string;
    readonly company: string;
    readonly message: string;
    readonly includeContext: boolean;
}

interface SubmitResult {
    readonly success: boolean;
    readonly statusCode: number;
    readonly message: string;
    readonly errorMessage: string | null;
}

export const ContactTemplate = (initial: ContactClientProperties) => {
    const [email, setEmail] = useState(initial.prefilledEmail);
    const [name, setName] = useState('');
    const [company, setCompany] = useState('');
    const [message, setMessage] = useState('');
    const [includeContext, setIncludeContext] = useState(initial.defaultIncludeContext);
    const [scanRunId, setScanRunId] = useState<number | null>(
        initial.availableScans.length > 0 ? initial.availableScans[0].runId : null,
    );
    const [result, setResult] = useState<SubmitResult | null>(null);

    // Kentico's Command<T> only exposes `execute` — no built-in pending flag. Track in-flight
    // state with a local useState; toggle true around the execute call and false in `after`.
    const [isPending, setIsPending] = useState(false);
    const { execute } = usePageCommand<SubmitResult, SubmitData>('SubmitContact', {
        after: (r) => {
            setIsPending(false);
            if (r) {
                setResult(r);
                // Clear the form on success so the admin doesn't accidentally re-submit by
                // clicking twice. Persist the email — the same operator will likely submit
                // follow-up quotes and shouldn't retype it every time.
                if (r.success) {
                    setMessage('');
                }
            }
        },
    });

    const canSubmit = scanRunId !== null && email.trim().length > 0 && !isPending;

    // Submit path — Kentico's <Button> fires this directly rather than relying on the enclosing
    // form's native submit, because Button doesn't consistently propagate as type="submit"
    // across admin versions. The form wrapper is kept for semantics + native Enter-key handling.
    const submitQuote = () => {
        if (!canSubmit || scanRunId === null) return;
        setResult(null);
        setIsPending(true);
        execute({
            scanRunId,
            contactEmail: email.trim(),
            contactName: name.trim(),
            company: company.trim(),
            message: message.trim(),
            includeContext,
        });
    };

    const onSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        submitQuote();
    };

    if (initial.availableScans.length === 0) {
        return (
            <Page maxWidth={720}>
                <EmptyState headline="No completed scans to reference">
                    Run at least one Sentinel scan before requesting a quote — the submission includes the findings
                    that need remediation, so there has to be a scan to point at.
                </EmptyState>
            </Page>
        );
    }

    return (
        <Page maxWidth={760}>
            <PageHeader
                title="Request a remediation quote"
                description="Send a sanitized scan summary to Refined Element. We reply with a fixed-price quote to remediate the findings. Nothing from your database is transmitted — only the scan-run metadata plus sanitized finding rows."
            />

            <form onSubmit={onSubmit}>
                <Card
                    headline="Quote request"
                    footer={
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <Button
                                type={ButtonType.Button}
                                label={isPending ? 'Sending…' : 'Request quote'}
                                onClick={submitQuote}
                                size={ButtonSize.M}
                                color={ButtonColor.Primary}
                                disabled={!canSubmit}
                            />
                        </div>
                    }
                >
                    <Stack spacing={Spacing.L}>
                        <Select
                            id="sentinel-contact-scan"
                            label="Scan to reference"
                            markAsRequired
                            value={scanRunId === null ? '' : String(scanRunId)}
                            onChange={(v) => { if (v) setScanRunId(Number(v)); }}
                        >
                            {initial.availableScans.map((s) => (
                                <MenuItem
                                    key={s.runId}
                                    value={String(s.runId)}
                                    primaryLabel={`${s.label} (${s.findingsCount} finding${s.findingsCount === 1 ? '' : 's'})`}
                                />
                            ))}
                        </Select>

                        <Input
                            id="sentinel-contact-email"
                            label="Email"
                            markAsRequired
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@company.com"
                            autoComplete="email"
                        />

                        <Row spacing={Spacing.M}>
                            <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                                <Input
                                    id="sentinel-contact-name"
                                    label="Name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Optional"
                                    autoComplete="name"
                                />
                            </Column>
                            <Column cols={Cols.Col12} colsSm={Cols.Col6}>
                                <Input
                                    id="sentinel-contact-company"
                                    label="Company"
                                    value={company}
                                    onChange={(e) => setCompany(e.target.value)}
                                    placeholder="Optional"
                                    autoComplete="organization"
                                />
                            </Column>
                        </Row>

                        <TextArea
                            id="sentinel-contact-message"
                            label="Message"
                            value={message}
                            minRows={4}
                            onChange={(e) => setMessage(e.target.value)}
                            placeholder="Optional context — deadlines, specific rules you care about, stack constraints, etc."
                        />

                        <Checkbox
                            label="Include finding context"
                            checked={includeContext}
                            onChange={(_e, checked) => setIncludeContext(checked)}
                            explanationText="Sends full finding messages + locations so the quote is more accurate. Off by default because finding text can reference internal paths and class names."
                        />
                    </Stack>
                </Card>
            </form>

            {result && <ResultBar result={result} />}

            <Muted>
                Submissions go to <Code>{initial.contactEndpoint}</Code>.
            </Muted>
        </Page>
    );
};

const ResultBar = ({ result }: { result: SubmitResult }) => {
    const body = (
        <Stack spacing={Spacing.XS}>
            <strong>{result.success ? 'Quote request sent' : 'Submission failed'}</strong>
            <span>
                {result.success
                    ? `Server returned HTTP ${result.statusCode}. We'll be in touch at the email you provided within one business day.`
                    : result.errorMessage ?? `Server returned HTTP ${result.statusCode}.`}
            </span>
            {result.message && <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{result.message}</pre>}
        </Stack>
    );
    return result.success
        ? <NotificationBarInfo noBoldWeight>{body}</NotificationBarInfo>
        : <NotificationBarAlert noBoldWeight>{body}</NotificationBarAlert>;
};
