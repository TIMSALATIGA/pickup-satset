import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { resolveProofPhotoUrl } from '../utils/imageUpload';

interface ProofImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export const ProofImage: React.FC<ProofImageProps> = ({ src, alt, className = '' }) => {
  const [resolvedUrl, setResolvedUrl] = useState<string>(() =>
    src && !src.startsWith('fsproof://') ? src : ''
  );
  const [loading, setLoading] = useState<boolean>(() => Boolean(src?.startsWith('fsproof://')));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    if (!src) {
      setResolvedUrl('');
      setLoading(false);
      setFailed(false);
      return;
    }

    if (!src.startsWith('fsproof://')) {
      setResolvedUrl(src);
      setLoading(false);
      setFailed(false);
      return;
    }

    setLoading(true);
    setFailed(false);
    resolveProofPhotoUrl(src)
      .then((url) => {
        if (!active) return;
        if (url) {
          setResolvedUrl(url);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [src]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-[11px] text-slate-400 animate-pulse ${className}`}
      >
        Memuat foto...
      </div>
    );
  }

  if (failed || !resolvedUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-slate-400 ${className}`}
        title="Foto bukti tidak tersedia"
      >
        <ImageOff className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
