"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signAvatarUpload, updateProfile } from "@/app/actions";
import PersonalInformationForm, {
  type PersonalFields,
} from "@/components/settings/PersonalInformationForm";
import ProfileFormActions from "@/components/settings/ProfileFormActions";
import ProfilePhotoEditor from "@/components/settings/ProfilePhotoEditor";
import PublicProfileForm, { BIO_MAX } from "@/components/settings/PublicProfileForm";
import AvatarStylePicker from "@/components/settings/AvatarStylePicker";
import { NO_PHOTO } from "@/lib/avatar";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import { DEFAULT_COUNTRY } from "@/lib/regions";
import { setUnsaved } from "@/lib/unsaved";

type Signed = { url: string; apiKey: string; folder: string; timestamp: number; signature: string };

// Posts straight to Cloudinary with XHR, since fetch has no upload progress.
function uploadWithProgress(
  file: File,
  signed: Signed,
  onProgress: (percent: number) => void,
  xhr: XMLHttpRequest,
) {
  return new Promise<string>((resolve, reject) => {
    const body = new FormData();
    body.append("file", file);
    body.append("api_key", signed.apiKey);
    body.append("folder", signed.folder);
    body.append("timestamp", String(signed.timestamp));
    body.append("signature", signed.signature);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      try {
        const url = JSON.parse(xhr.responseText)?.secure_url;
        if (xhr.status < 300 && typeof url === "string") return resolve(url);
      } catch {}
      reject(new Error("upload failed"));
    };
    xhr.onerror = () => reject(new Error("upload failed"));
    xhr.onabort = () => reject(new Error("aborted"));
    xhr.open("POST", signed.url);
    xhr.send(body);
  });
}

type Fields = PersonalFields & { name: string; bio: string };

// Lets a signed-in reader change their display name, photo and private
// details. `avatar` is a custom upload (Cloudinary), `picture` the Google
// photo fallback. Save stays disabled until something actually changes.
export default function EditProfileForm({
  name,
  dob,
  gender,
  country,
  state,
  bio,
  avatar,
  picture,
  avatarUrl,
  avatarSeed,
  avatarStyle,
}: {
  name: string;
  dob?: string;
  gender?: string;
  country?: string;
  state?: string;
  bio?: string;
  avatar?: string;
  picture?: string;
  avatarUrl?: string | null;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
}) {
  const router = useRouter();
  // `saved` is the baseline Cancel resets to and `dirty` compares against;
  // `savedAvatar` tracks the persisted photo the same way.
  const [saved, setSaved] = useState<Fields>({
    name,
    dob: dob ?? "",
    gender: gender ?? "",
    country: country ?? DEFAULT_COUNTRY,
    state: state ?? "",
    bio: bio ?? "",
  });
  const [fields, setFields] = useState<Fields>(saved);
  const [savedAvatar, setSavedAvatar] = useState(avatar);
  const [generatedSeed, setGeneratedSeed] = useState(avatarSeed || "");
  const [generatedStyle, setGeneratedStyle] = useState<AvatarStyle>(avatarStyle || "aurora");
  const [preview, setPreview] = useState<string | null>(null);
  const [nextFile, setNextFile] = useState<File | null>(null);
  const [nextPhoto, setNextPhoto] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [photoChoice, setPhotoChoice] = useState<"google" | "none" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const upload = useRef<XMLHttpRequest | null>(null);
  const objectUrl = useRef<string | null>(null);

  const uploading = progress !== null;
  const photoSource = preview
    ? "custom"
    : (photoChoice ??
      (savedAvatar === NO_PHOTO ? "none" : savedAvatar ? "custom" : picture ? "google" : "none"));
  const shownPhoto =
    preview ??
    (photoSource === "custom" ? (avatarUrl || savedAvatar) : photoSource === "google" ? picture : undefined);

  const today = new Date().toISOString().slice(0, 10);
  const dobError =
    fields.dob && (fields.dob < "1900-01-01" || fields.dob > today)
      ? "Enter a valid date of birth — it can't be in the future."
      : null;
  const bioInvalid = fields.bio.length > BIO_MAX;
  const dirty =
    fields.name !== saved.name ||
    fields.dob !== saved.dob ||
    fields.gender !== saved.gender ||
    fields.country !== saved.country ||
    fields.state !== saved.state ||
    fields.bio !== saved.bio ||
    nextFile !== null ||
    nextPhoto !== null ||
    photoChoice !== null;

  const update = (key: keyof Fields, value: string) => {
    setNotice(null);
    // A country switch clears any state that may not exist there.
    setFields((current) =>
      key === "country" ? { ...current, country: value, state: "" } : { ...current, [key]: value },
    );
  };

  // Warn before leaving with unsaved changes — beforeunload catches reloads
  // and tab closes; the click capture catches in-app navigation, and the
  // shared flag lets the settings dropdown ask before it navigates too.
  useEffect(() => {
    setUnsaved(dirty);
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement).closest?.("a[href]");
      const href = anchor?.getAttribute("href") ?? "";
      if (!href.startsWith("/") || href.startsWith("//")) return;
      if (anchor?.getAttribute("target") === "_blank") return;
      if (!window.confirm("You have unsaved changes. Leave without saving?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      setUnsaved(false);
    };
  }, [dirty]);

  const cancelUpload = () => {
    upload.current?.abort();
    upload.current = null;
    setProgress(null);
  };

  useEffect(
    () => () => {
      upload.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  // A cropped file (or an uncroppable GIF) ready to upload on save.
  const chooseFile = (file: File, previewUrl: string) => {
    if (objectUrl.current && objectUrl.current !== previewUrl) {
      URL.revokeObjectURL(objectUrl.current);
    }
    objectUrl.current = previewUrl.startsWith("blob:") ? previewUrl : null;
    setPhotoError(null);
    setNotice(null);
    setPhotoChoice(null);
    setNextPhoto(null);
    setNextFile(file);
    setPreview(previewUrl);
  };

  const clearPendingPhoto = () => {
    setPreview(null);
    setNextFile(null);
    setNextPhoto(null);
    setPhotoError(null);
  };

  // Uploads the picked photo straight to Cloudinary so progress can be shown.
  // Returns the hosted URL, or null if it failed or was cancelled.
  const uploadPhoto = async (file: File) => {
    const xhr = new XMLHttpRequest();
    upload.current = xhr;
    setProgress(0);
    try {
      const signed = await signAvatarUpload();
      if ("message" in signed) throw new Error(signed.message);
      if (upload.current !== xhr) return null;
      const url = await uploadWithProgress(file, signed, setProgress, xhr);
      if (upload.current !== xhr) return null;
      setNextPhoto(url);
      setNextFile(null);
      return url;
    } catch (err) {
      if (upload.current === xhr) {
        setPhotoError(
          err instanceof Error && err.message !== "upload failed"
            ? err.message
            : "The photo couldn't be uploaded. Try again.",
        );
      }
      return null;
    } finally {
      if (upload.current === xhr) {
        upload.current = null;
        setProgress(null);
      }
    }
  };

  const cancel = () => {
    cancelUpload();
    setFields(saved);
    clearPendingPhoto();
    setPhotoChoice(null);
    setError(null);
    setNotice(null);
  };

  const save = () => {
    if (pending || uploading || !dirty || dobError || bioInvalid) return;
    setError(null);
    setNotice(null);
    setPhotoError(null);
    startTransition(async () => {
      const photo = nextFile ? await uploadPhoto(nextFile) : nextPhoto;
      if (nextFile && !photo) return;
      const result = await updateProfile({
        name: fields.name,
        dob: fields.dob,
        gender: fields.gender,
        country: fields.country,
        state: fields.state,
        about: fields.bio,
        ...(photo
          ? { avatar: photo }
          : photoChoice === "google"
            ? { avatar: "" }
            : photoChoice === "none"
              ? { avatar: NO_PHOTO }
              : {}),
      });
      if (result?.message) {
        setError(result.message);
        return;
      }
      // The server trims name/bio — mirror that so the fields compare clean.
      const persisted = {
        name: fields.name.trim(),
        dob: fields.dob,
        gender: fields.gender,
        country: fields.country,
        state: fields.state,
        bio: fields.bio.trim(),
      };
      setSaved(persisted);
      setFields(persisted);
      if (photo) setSavedAvatar(photo);
      else if (photoChoice === "google") setSavedAvatar(undefined);
      else if (photoChoice === "none") setSavedAvatar(NO_PHOTO);
      setPreview(null);
      setPhotoChoice(null);
      setNextPhoto(null);
      setNotice("Your changes were saved.");
      router.refresh();
    });
  };

  return (
    <form
      className="settings-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <PublicProfileForm
        name={fields.name}
        bio={fields.bio}
        disabled={pending || uploading}
        onName={(value) => update("name", value)}
        onBio={(value) => update("bio", value)}
        photoEditor={
          <>
            <ProfilePhotoEditor
              photo={shownPhoto}
              name={fields.name}
              avatarSeed={generatedSeed}
              avatarStyle={generatedStyle}
              uploading={uploading}
              progress={progress}
              error={photoError}
              disabled={pending || uploading}
              canUseGoogle={Boolean(picture) && photoSource !== "google"}
              canRemove={photoSource !== "none"}
              onFile={chooseFile}
              onError={setPhotoError}
              onUseGoogle={() => {
                clearPendingPhoto();
                setPhotoChoice("google");
              }}
              onRemove={() => {
                clearPendingPhoto();
                setPhotoChoice("none");
              }}
            />
            {!shownPhoto && generatedSeed && (
              <AvatarStylePicker
                name={fields.name}
                seed={generatedSeed}
                style={generatedStyle}
                onChange={(seed, style) => {
                  setGeneratedSeed(seed);
                  setGeneratedStyle(style);
                }}
              />
            )}
          </>
        }
      />
      <PersonalInformationForm
        fields={fields}
        dobError={dobError}
        disabled={pending || uploading}
        onChange={update}
      />
      <ProfileFormActions
        canSave={dirty && !dobError && !bioInvalid}
        pending={pending}
        uploading={uploading}
        error={error}
        notice={notice}
        onCancel={cancel}
      />
    </form>
  );
}
