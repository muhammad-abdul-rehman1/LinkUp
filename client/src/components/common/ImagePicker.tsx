import { useRef } from 'react';
import toast from 'react-hot-toast';
import { IMAGE_ACCEPT, validateFile } from '../../lib/files';
import { Avatar } from './Avatar';
import { IconCamera } from './Icons';
import { Spinner } from './ui';

interface Props {
  name: string;
  src: string | null;
  seed?: string;
  group?: boolean;
  editable?: boolean;
  busy?: boolean;
  size?: 'lg' | 'xl';
  onPick: (file: File) => void;
}

/** Large avatar that opens a file chooser when clicked (profile / group photo). */
export function ImagePicker({ name, src, seed, group, editable = true, busy = false, size = 'xl', onPick }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  if (!editable) return <Avatar name={name} src={src} seed={seed} group={group} size={size} />;

  return (
    <>
      <button
        type="button"
        className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label="Change photo"
      >
        <Avatar name={name} src={src} seed={seed} group={group} size={size} />
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-full bg-black/45 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100">
          {busy ? <Spinner className="h-6 w-6" /> : <IconCamera className="h-6 w-6" />}
          {!busy && size === 'xl' && 'Change photo'}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const error = validateFile(file, { imagesOnly: true });
          if (error) toast.error(error);
          else onPick(file);
        }}
      />
    </>
  );
}
