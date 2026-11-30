// Loaded lazily (React.lazy) because the emoji data is large.
import EmojiPicker, { EmojiStyle, Theme } from 'emoji-picker-react';

export default function EmojiPickerPopover({ onPick, dark }: { onPick: (emoji: string) => void; dark: boolean }) {
  return (
    <EmojiPicker
      onEmojiClick={(data) => onPick(data.emoji)}
      theme={dark ? Theme.DARK : Theme.LIGHT}
      emojiStyle={EmojiStyle.NATIVE} // system emoji: no images fetched from a CDN
      lazyLoadEmojis
      previewConfig={{ showPreview: false }}
      width={320}
      height={380}
    />
  );
}
