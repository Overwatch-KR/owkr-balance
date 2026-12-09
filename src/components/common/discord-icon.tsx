/** @description Discord 버튼의 텍스트 옆에 흰색 심볼을 표시한다. */
export function DiscordIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
    return (
        <img
            src={`${import.meta.env.BASE_URL}brand/discord-symbol-white.svg`}
            alt=""
            aria-hidden="true"
            width={size}
            height={size * 0.75}
            className={`h-auto shrink-0 ${className}`}
        />
    );
}
