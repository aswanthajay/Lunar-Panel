import React, { Suspense } from 'react';
import styled, { css, keyframes } from 'styled-components/macro';
import tw from 'twin.macro';
import ErrorBoundary from '@/components/elements/ErrorBoundary';

export type SpinnerSize = 'small' | 'base' | 'large';

interface Props {
    size?: SpinnerSize;
    centered?: boolean;
    isBlue?: boolean;
    className?: string;
}

interface Spinner extends React.FC<Props> {
    Size: Record<'SMALL' | 'BASE' | 'LARGE', SpinnerSize>;
    Suspense: React.FC<Props>;
}

const votionPulse = keyframes`
    0%, 100% {
        opacity: 1;
        transform: scale(1);
    }
    50% {
        opacity: 0.6;
        transform: scale(0.95);
    }
`;

const VotionPulseImg = styled.img<{ $size: SpinnerSize }>`
    height: auto;
    user-select: none;
    pointer-events: none;
    object-fit: contain;
    animation: ${votionPulse} 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
    filter: drop-shadow(0 0 18px rgba(255, 255, 255, 0.18));
    ${(props) =>
        props.$size === 'small'
            ? css`
                  width: 16px;
                  height: 16px;
                  filter: none;
              `
            : props.$size === 'large'
            ? css`
                  width: min(200px, 60vw);
              `
            : css`
                  width: min(130px, 45vw);
              `};
`;

export const PulseLoader: React.FC<{ size?: SpinnerSize; isBlue?: boolean; className?: string }> = ({
    size = 'base',
    className = '',
}) => {
    if (size === 'small') {
        return (
            <div className={`inline-flex items-center justify-center shrink-0 ${className}`} aria-label="Loading...">
                <VotionPulseImg src="/votion-logo-metallic.png" alt="Loading..." $size="small" />
            </div>
        );
    }

    return (
        <div className={`inline-flex items-center justify-center shrink-0 ${className}`} aria-label="Loading Votion Cloud...">
            <VotionPulseImg src="/votion-cloud-logo.png" alt="Loading Votion Cloud..." $size={size} />
        </div>
    );
};

const Spinner: Spinner = ({ centered, size = 'base', className, isBlue, ...props }) =>
    centered ? (
        <div css={[tw`flex justify-center items-center`, size === 'large' ? tw`m-20` : tw`m-6`]}>
            <PulseLoader size={size} isBlue={isBlue} className={className} />
        </div>
    ) : (
        <PulseLoader size={size} isBlue={isBlue} className={className} />
    );
Spinner.displayName = 'Spinner';

Spinner.Size = {
    SMALL: 'small',
    BASE: 'base',
    LARGE: 'large',
};

Spinner.Suspense = ({ children, centered = true, size = Spinner.Size.LARGE, ...props }) => (
    <Suspense fallback={<Spinner centered={centered} size={size} {...props} />}>
        <ErrorBoundary>{children}</ErrorBoundary>
    </Suspense>
);
Spinner.Suspense.displayName = 'Spinner.Suspense';

export default Spinner;
