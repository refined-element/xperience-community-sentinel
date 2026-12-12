import React from 'react';
import {
    Box,
    Callout,
    CalloutPlacementType,
    CalloutType,
    Colors,
    Headline,
    HeadlineSize,
    NotificationBarAlert,
    NotificationBarInfo,
    SimpleStatusDefault,
    SimpleStatusError,
    SimpleStatusSize,
    SimpleStatusSuccess,
    SimpleStatusWarning,
    Spacing,
    Stack,
} from '@kentico/xperience-admin-components';

// Small Sentinel-specific compositions of Kentico admin components, shared by every template.
// Nothing in here draws its own chrome: layout comes from Box/Stack, typography from Headline,
// status from SimpleStatus, messages from NotificationBar/Callout, and every colour is a
// `Colors` design token (a CSS custom property the admin shell defines at runtime, so the
// screens also follow the admin's theme instead of hard-coding a palette).

export type Severity = 'Error' | 'Warning' | 'Info' | string;

// Chart fills / accents that must be plain colour values (SVG fill, ProgressBar has no colour
// prop). Same tokens the admin uses for its own alert / warning / neutral icons.
export const severityToken = (severity: Severity): Colors =>
    severity === 'Error' ? Colors.AlertIcon : severity === 'Warning' ? Colors.WarningIcon : Colors.IconLowEmphasis;

// Page wrapper. Kentico's own templates sit on the grey "desk" with spacing from the Spacing
// scale; maxWidth keeps long forms readable on wide screens.
export const Page = ({ maxWidth, children }: { maxWidth: number; children: React.ReactNode }) => (
    <div style={{ maxWidth, margin: '0 auto' }}>
        <Box spacingX={Spacing.XXL} spacingY={Spacing.XL}>
            <Stack spacing={Spacing.XL}>{children}</Stack>
        </Box>
    </div>
);

// Headline renders a <div>, so give it heading semantics for screen readers.
export const Heading = ({ level, size, children }: { level: 1 | 2 | 3; size: HeadlineSize; children: React.ReactNode }) => (
    <div role="heading" aria-level={level}>
        <Headline size={size}>{children}</Headline>
    </div>
);

export const PageHeader = ({
    title,
    description,
    actions,
}: {
    title: string;
    description?: React.ReactNode;
    actions?: React.ReactNode;
}) => (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.M, flexWrap: 'wrap' }}>
        <Stack spacing={Spacing.XS}>
            <Heading level={1} size={HeadlineSize.L}>{title}</Heading>
            {description && <Muted>{description}</Muted>}
        </Stack>
        {actions && <div style={{ display: 'flex', gap: Spacing.S, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
);

// Secondary copy in the admin's low-emphasis text colour.
export const Muted = ({ children, as = 'div' }: { children: React.ReactNode; as?: 'div' | 'span' | 'p' }) =>
    React.createElement(as, { style: { color: Colors.TextLowEmphasis, margin: 0 } }, children);

// Empty / not-yet-possible states use Kentico's "quick tip" callout on the desk.
export const EmptyState = ({
    headline,
    children,
    action,
}: {
    headline: string;
    children: React.ReactNode;
    action?: React.ReactNode;
}) => (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Box spacingY={Spacing.XXXXL}>
            <Callout type={CalloutType.QuickTip} placement={CalloutPlacementType.OnDesk} headline={headline} actionButton={action}>
                {children}
            </Callout>
        </Box>
    </div>
);

export type Feedback = { tone: 'success' | 'error'; text: string };

// Command feedback. Errors use the alert bar (role="alert"); successes the info bar (role="note").
export const FeedbackBar = ({ feedback, onDismiss }: { feedback: Feedback; onDismiss?: () => void }) =>
    feedback.tone === 'error' ? (
        <NotificationBarAlert onDismiss={onDismiss}>{feedback.text}</NotificationBarAlert>
    ) : (
        <NotificationBarInfo onDismiss={onDismiss}>{feedback.text}</NotificationBarInfo>
    );

// Severity status: icon + text label, so severity is never conveyed by colour alone.
export const SeverityStatus = ({ severity, label, size = SimpleStatusSize.S }: { severity: Severity; label?: string; size?: SimpleStatusSize }) => {
    const text = label ?? severity;
    if (severity === 'Error') return <SimpleStatusError size={size} content={{ label: text }} />;
    if (severity === 'Warning') return <SimpleStatusWarning size={size} content={{ label: text }} />;
    return <SimpleStatusDefault size={size} iconColor={Colors.IconLowEmphasis} content={{ label: text, iconName: 'xp-i-circle' }} />;
};

export const CleanStatus = ({ label }: { label: string }) => (
    <SimpleStatusSuccess size={SimpleStatusSize.XS} content={{ label, iconName: 'xp-check-circle' }} />
);

// Monospace for rule IDs, config keys and locations — the one place we style text directly,
// because Kentico ships no inline-code component.
export const Code = ({ children }: { children: React.ReactNode }) => (
    <code style={{ fontFamily: 'Consolas, "SFMono-Regular", Menlo, monospace', overflowWrap: 'anywhere' }}>{children}</code>
);

export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
    `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
