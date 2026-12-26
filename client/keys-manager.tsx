import { useRpc } from "@getpaseo/plugin/client";
import { copyText, Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  keysDeleteRpc,
  keysDeployRpc,
  keysGenerateRpc,
  keysImportRpc,
  keysListRpc,
  keysPassphraseRpc,
  type KeyInfo,
  type KeyOpResult,
  type Server,
} from "../shared/rpc";
import { useRefreshServers } from "./data";
import { errorMessage, isHovered, MONO, useLinger, type Styles } from "./util";
import { confirmAction, isWeb, pickFiles } from "./web";
import { Btn, Check, Dot, Empty, ErrorBox, IconBtn, Tabs } from "./widgets";
import { tr } from "./i18n";

export const KEYS_KEY = ["ssh-manager", "keys"];

export function useKeys() {
  const list = useRpc(keysListRpc);
  return useQuery({ queryKey: KEYS_KEY, queryFn: () => list({}), staleTime: 15_000 });
}

function Label({ s, children }: { s: Styles; children: string }) {
  return <Text style={s.muted}>{children}</Text>;
}

function Input(props: {
  s: Styles;
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  secure?: boolean;
  mono?: boolean;
  multiline?: boolean;
}) {
  const { s } = props;
  return (
    <TextInput
      value={props.value}
      onChangeText={props.onChange}
      placeholder={props.placeholder}
      placeholderTextColor={s.c.foregroundMuted}
      secureTextEntry={props.secure}
      multiline={props.multiline}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      textAlignVertical={props.multiline ? "top" : undefined}
      style={[s.input, props.mono ? { fontFamily: MONO, fontSize: 11 } : null, props.multiline ? { minHeight: 140 } : null]}
    />
  );
}

function SecurityNote({ s, children }: { s: Styles; children: string }) {
  return (
    <View style={[s.row, { gap: 8, alignItems: "flex-start", padding: 8, borderRadius: 4, borderWidth: 1, borderColor: s.c.border, backgroundColor: s.c.surface1 }]}>
      <Icon name="ShieldCheck" size={16} color={s.x.green} />
      <Text style={[s.small, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Generate (MobaKeyGen)                                               */
/* ------------------------------------------------------------------ */

function GenerateModal({ s, open, onClose }: { s: Styles; open: boolean; onClose(): void }) {
  s = s.modal; // dialogs keep the Paseo theme
  const generate = useRpc(keysGenerateRpc);
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<"ed25519" | "rsa" | "ecdsa">("ed25519");
  const [comment, setComment] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [remember, setRemember] = useState(true);
  const mismatch = pass !== pass2;
  const mutation = useMutation({
    mutationFn: () => generate({ name: name.trim(), type, comment: comment.trim() || undefined, passphrase: pass || undefined, rememberPassphrase: remember }),
    onSuccess: (res) => {
      toast.show(tr("key_name_generated", { name: res.key.name }), { variant: "success" });
      void qc.invalidateQueries({ queryKey: KEYS_KEY });
      onClose();
    },
  });
  return (
    <Modal title={tr("generate_a_key_pair_mobakeygen")} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        <Label s={s}>{tr("name")}</Label>
        <Input s={s} value={name} onChange={setName} placeholder="cle-prod" />
        <Label s={s}>Type</Label>
        <Tabs<"ed25519" | "rsa" | "ecdsa">
          s={s}
          value={type}
          onChange={setType}
          options={[
            { value: "ed25519", label: tr("ed25519_recommended"), icon: "Sparkles" },
            { value: "rsa", label: "RSA 4096", icon: "KeyRound" },
            { value: "ecdsa", label: "ECDSA 521", icon: "KeyRound" },
          ]}
        />
        <Label s={s}>{tr("comment_visible_in_authorized_keys")}</Label>
        <Input s={s} value={comment} onChange={setComment} placeholder={`${name || "cle"}@paseo`} />
        <Label s={s}>{tr("passphrase_strongly_recommended")}</Label>
        <Input s={s} value={pass} onChange={setPass} secure />
        <Label s={s}>{tr("confirm_the_passphrase")}</Label>
        <Input s={s} value={pass2} onChange={setPass2} secure />
        {mismatch && pass2 ? <Text style={[s.small, { color: s.x.red }]}>{tr("the_passphrases_differ")}</Text> : null}
        {pass ? (
          <Check s={s} checked={remember} onToggle={() => setRemember(!remember)} label={tr("remember_the_passphrase_on_the_paseo_host_for_sftp_monitorin")} />
        ) : null}
        <SecurityNote s={s}>
          La clé est générée directement sur l'hôte Paseo par ssh-keygen et stockée dans un dossier 0700 (fichier 0600). La clé privée n'est
          jamais renvoyée à l'application : seule la clé publique est affichée et publiée. La phrase de passe est transmise à ssh-keygen par
          SSH_ASKPASS, jamais en argument de commande.
        </SecurityNote>
        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          <Btn s={s} label={tr("cancel")} onPress={onClose} />
          <Btn s={s} primary icon="KeyRound" label={tr("generate")} disabled={!name.trim() || mismatch} busy={mutation.isPending} onPress={() => mutation.mutate()} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

type ImportSource = "path" | "file" | "paste";

function ImportKeyModal({ s, open, puttygen, onClose }: { s: Styles; open: boolean; puttygen: boolean; onClose(): void }) {
  s = s.modal; // dialogs keep the Paseo theme
  const doImport = useRpc(keysImportRpc);
  const qc = useQueryClient();
  const toast = useToast();
  const [source, setSource] = useState<ImportSource>("path");
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [remember, setRemember] = useState(true);
  const mutation = useMutation({
    mutationFn: () =>
      doImport({
        name: name.trim() || (fileName ?? path.split("/").pop() ?? "cle").replace(/\.(ppk|pem|key)$/i, ""),
        privateKey: source === "path" ? undefined : text,
        path: source === "path" ? path.trim() : undefined,
        passphrase: pass || undefined,
        rememberPassphrase: remember,
      }),
    onSuccess: (res) => {
      setText("");
      toast.show(tr("key_name_imported_type", { name: res.key.name, type: res.key.type }), { variant: "success" });
      void qc.invalidateQueries({ queryKey: KEYS_KEY });
      onClose();
    },
  });
  const choose = async () => {
    const files = await pickFiles();
    const f = files[0];
    if (!f) return;
    if (f.size > 64 * 1024) {
      toast.error(tr("this_file_is_too_large_to_be_a_private_key"));
      return;
    }
    const bytes = new Uint8Array(await f.slice(0, f.size).arrayBuffer());
    let str = "";
    for (let i = 0; i < bytes.length; i += 1) str += String.fromCharCode(bytes[i]!);
    setText(str);
    setFileName(f.name);
    if (!name) setName(f.name.replace(/\.(ppk|pem|key)$/i, ""));
  };
  const ready = source === "path" ? !!path.trim() : !!text.trim();
  return (
    <Modal title={tr("import_a_private_key")} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        <Tabs<ImportSource>
          s={s}
          value={source}
          onChange={setSource}
          options={[
            { value: "path", label: tr("path_on_the_paseo_host"), icon: "HardDrive" },
            ...(isWeb ? [{ value: "file" as const, label: tr("file_from_this_computer"), icon: "FileUp" }] : []),
            { value: "paste", label: tr("paste"), icon: "ClipboardPaste" },
          ]}
        />
        {source === "path" ? (
          <>
            <Label s={s}>{tr("private_key_file_present_on_the_paseo_machine")}</Label>
            <Input s={s} value={path} onChange={setPath} placeholder="~/cles/id_rsa ou ~/cles/srv.ppk" mono />
            <SecurityNote s={s}>
              Méthode la plus sûre : la clé ne transite pas par l'application. Copiez-la d'abord sur l'hôte (ex. scp depuis votre PC), elle
              est ensuite recopiée dans le coffre du plugin (0600) ; vous pouvez alors supprimer la copie d'origine.
            </SecurityNote>
          </>
        ) : null}
        {source === "file" ? (
          <View style={[s.row, { gap: 8 }]}>
            <Btn s={s} primary icon="FileUp" label={tr("choose_the_key_id_rsa_pem_ppk")} onPress={() => void choose()} />
            {fileName ? <Text style={s.muted}>{fileName}</Text> : null}
          </View>
        ) : null}
        {source === "paste" ? (
          <Input s={s} value={text} onChange={setText} multiline mono placeholder={"-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----"} />
        ) : null}
        {source !== "path" ? (
          <SecurityNote s={s}>
            La clé est envoyée une seule fois au daemon par la connexion Paseo déjà authentifiée, validée puis stockée en 0600. Elle n'est
            jamais renvoyée ni affichée. Gardez une phrase de passe sur la clé si elle doit transiter.
          </SecurityNote>
        ) : null}
        <Label s={s}>{tr("name_in_the_manager")}</Label>
        <Input s={s} value={name} onChange={setName} placeholder="cle-mobaxterm" />
        <Label s={s}>{tr("key_passphrase_if_it_has_one_x")}</Label>
        <Input s={s} value={pass} onChange={setPass} secure />
        {pass ? (
          <Check s={s} checked={remember} onToggle={() => setRemember(!remember)} label={tr("remember_the_passphrase_on_the_paseo_host")} />
        ) : null}
        {!puttygen ? (
          <Text style={s.small}>{tr("putty_keys_ppk_install_puttygen_on_the_host_sudo_apt_install")}</Text>
        ) : (
          <Text style={s.small}>{tr("putty_keys_ppk_are_converted_to_the_openssh_format_automatic")}</Text>
        )}
        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          <Btn s={s} label={tr("cancel")} onPress={onClose} />
          <Btn s={s} primary icon="Import" label={tr("import")} disabled={!ready} busy={mutation.isPending} onPress={() => mutation.mutate()} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Deploy to servers                                                   */
/* ------------------------------------------------------------------ */

type DeployAction = "publish" | "check" | "revoke";

function DeployModal({ s, open, keyInfo, servers, initial, onClose }: { s: Styles; open: boolean; keyInfo: KeyInfo; servers: readonly Server[]; initial: DeployAction; onClose(): void }) {
  s = s.modal; // dialogs keep the Paseo theme
  const deploy = useRpc(keysDeployRpc);
  const qc = useQueryClient();
  const refreshServers = useRefreshServers();
  const [action, setAction] = useState<DeployAction>(initial);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [setIdentity, setSetIdentity] = useState(true);
  const [results, setResults] = useState<KeyOpResult[] | null>(null);
  const ids = servers.filter((x) => selected[x.id]).map((x) => x.id);
  const mutation = useMutation({
    mutationFn: () => deploy({ id: keyInfo.id, serverIds: ids, action, setAsIdentity: action === "publish" ? setIdentity : undefined }),
    onSuccess: (res) => {
      setResults(res.results);
      void qc.invalidateQueries({ queryKey: KEYS_KEY });
      refreshServers();
    },
  });
  const go = async () => {
    if (action === "revoke") {
      const ok = await confirmAction(
        tr("revoke_the_key"),
        tr("remove_name_from_the_ssh_authorized_keys_file_of_length_serv", { name: keyInfo.name, length: ids.length }),
        tr("revoke"),
      );
      if (!ok) return;
    }
    mutation.mutate();
  };
  return (
    <Modal title={tr("key_name_on_the_servers", { name: keyInfo.name })} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        <Tabs<DeployAction>
          s={s}
          value={action}
          onChange={(a) => {
            setAction(a);
            setResults(null);
          }}
          options={[
            { value: "publish", label: "Publier", icon: "Upload" },
            { value: "check", label: tr("verify"), icon: "ShieldQuestion" },
            { value: "revoke", label: tr("revoke"), icon: "ShieldX" },
          ]}
        />
        <Text style={s.muted}>
          {action === "publish"
            ? tr("adds_the_public_key_to_ssh_authorized_keys_creates_ssh_with")
            : action === "check"
              ? tr("tests_a_connection_with_this_key_only_no_password_no_shared")
              : tr("removes_only_the_lines_containing_this_public_key_refused_fo")}
        </Text>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={[s.muted, { fontWeight: "600" }]}>
            Sessions : {ids.length}/{servers.length}
          </Text>
          <View style={[s.row, { gap: 4 }]}>
            <Btn
              s={s}
              compact
              label="Toutes"
              onPress={() => {
                const next: Record<string, boolean> = {};
                servers.forEach((x) => (next[x.id] = true));
                setSelected(next);
              }}
            />
            <Btn s={s} compact label={tr("none")} onPress={() => setSelected({})} />
          </View>
        </View>
        <View style={{ gap: 2 }}>
          {servers.map((x) => {
            const r = results?.find((y) => y.id === x.id);
            return (
              <View key={x.id} style={{ gap: 2 }}>
                <View style={[s.row, { gap: 8 }]}>
                  <Check s={s} checked={!!selected[x.id]} onToggle={() => setSelected({ ...selected, [x.id]: !selected[x.id] })} />
                  <Icon name="SquareTerminal" size={13} color={x.color || s.x.ssh} />
                  <Text style={[s.text, { flex: 1 }]}>{x.name}</Text>
                  {r ? <Dot color={r.ok ? s.x.green : s.x.red} /> : null}
                </View>
                {r ? <Text style={[s.small, { paddingLeft: 46, color: r.ok ? s.c.foregroundMuted : s.x.red }]}>{r.message}</Text> : null}
              </View>
            );
          })}
        </View>
        {action === "publish" ? (
          <Check s={s} checked={setIdentity} onToggle={() => setSetIdentity(!setIdentity)} label={tr("use_this_key_for_these_sessions_once_the_connection_is_verif")} />
        ) : null}
        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          <Btn s={s} label={tr("close")} onPress={onClose} />
          <Btn
            s={s}
            primary
            danger={action === "revoke"}
            icon={action === "publish" ? "Upload" : action === "check" ? "ShieldQuestion" : "ShieldX"}
            label={action === "publish" ? "Publier" : action === "check" ? tr("verify") : tr("revoke")}
            disabled={!ids.length}
            busy={mutation.isPending}
            onPress={() => void go()}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Passphrase memory                                                   */
/* ------------------------------------------------------------------ */

function PassphraseModal({ s, open, keyInfo, onClose }: { s: Styles; open: boolean; keyInfo: KeyInfo; onClose(): void }) {
  s = s.modal; // dialogs keep the Paseo theme
  const set = useRpc(keysPassphraseRpc);
  const qc = useQueryClient();
  const toast = useToast();
  const [pass, setPass] = useState("");
  const mutation = useMutation({
    mutationFn: (value: string | null) => set({ id: keyInfo.id, passphrase: value }),
    onSuccess: (_, value) => {
      toast.show(value ? tr("passphrase_remembered_2") : tr("passphrase_forgotten"), { variant: "success" });
      void qc.invalidateQueries({ queryKey: KEYS_KEY });
      onClose();
    },
  });
  return (
    <Modal title={tr("passphrase_of_name", { name: keyInfo.name })} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        <Text style={s.muted}>
          Mémorisée, elle permet au Sftp, au monitoring et au multi-exec d'utiliser la clé sans terminal ouvert. Elle est vérifiée puis stockée
          en 0600 sur l'hôte Paseo et passée à ssh par SSH_ASKPASS.
        </Text>
        <Input s={s} value={pass} onChange={setPass} secure placeholder="Phrase de passe" />
        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          {keyInfo.passphraseStored ? <Btn s={s} danger icon="Trash2" label="Oublier" onPress={() => mutation.mutate(null)} /> : null}
          <Btn s={s} label={tr("cancel")} onPress={onClose} />
          <Btn s={s} primary icon="Save" label={tr("verify_and_remember")} disabled={!pass} busy={mutation.isPending} onPress={() => mutation.mutate(pass)} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Manager                                                             */
/* ------------------------------------------------------------------ */

type KeyDialog =
  | { kind: "generate" }
  | { kind: "import" }
  | { kind: "deploy"; key: KeyInfo; action: DeployAction }
  | { kind: "passphrase"; key: KeyInfo }
  | null;

export function KeyManager({ s, servers }: { s: Styles; servers: readonly Server[] }) {
  const keys = useKeys();
  const del = useRpc(keysDeleteRpc);
  const qc = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<KeyDialog>(null);
  const dlg = useLinger(dialog);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = keys.data?.keys ?? [];

  const remove = async (k: KeyInfo) => {
    const lines = [
      tr("permanently_delete_the_private_key_name_type_fingerprint_and", { name: k.name, type: k.type, fingerprint: k.fingerprint }),
      k.source === "ssh-dir"
        ? tr("warning_this_file_is_in_the_paseo_host_s_ssh_path_other_tool", { path: k.path })
        : "",
      k.usedBy.length ? tr("sessions_using_it_the_key_will_be_removed_from_them_p0", { p0: k.usedBy.join(", ") }) : "",
      tr("tip_revoke_it_on_the_servers_first_revoke_button_otherwise_i"),
      tr("this_action_cannot_be_undone"),
    ].filter(Boolean);
    if (!(await confirmAction(tr("delete_the_key"), lines.join("\n\n"), tr("delete")))) return;
    if (k.source === "ssh-dir" && !(await confirmAction(tr("confirm"), tr("really_delete_path", { path: k.path }), tr("yes_delete")))) return;
    try {
      const res = await del({ id: k.id, detach: true });
      toast.show(res.detached.length ? tr("key_deleted_and_removed_from_p0", { p0: res.detached.join(", ") }) : tr("key_deleted"), { variant: "success" });
      if (openId === k.id) setOpenId(null);
      void qc.invalidateQueries({ queryKey: KEYS_KEY });
      void qc.invalidateQueries({ queryKey: ["ssh-manager", "servers"] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={[s.row, { gap: 0, paddingHorizontal: 2, backgroundColor: s.x.toolbar, borderBottomWidth: 1, borderBottomColor: s.c.border }]}>
        <IconBtn s={s} icon="KeyRound" label={tr("generate_a_key_pair")} color={s.x.star} size={15} onPress={() => setDialog({ kind: "generate" })} />
        <IconBtn s={s} icon="Import" label={tr("import_a_private_key")} color={s.x.green} size={15} onPress={() => setDialog({ kind: "import" })} />
        <IconBtn s={s} icon="RefreshCw" label={tr("refresh")} color={s.x.green} size={15} onPress={() => void qc.invalidateQueries({ queryKey: KEYS_KEY })} />
      </View>
      <View style={{ padding: 8, gap: 6 }}>
        {keys.isLoading ? <ActivityIndicator color={s.c.accent} /> : null}
        {keys.error ? <ErrorBox s={s} message={errorMessage(keys.error)} /> : null}
        {keys.data && list.length === 0 ? (
          <Empty s={s} icon="KeyRound" text={tr("no_key_generate_a_key_pair_or_import_your_mobaxterm_putty_pr")}>
            <View style={[s.row, { gap: 8 }]}>
              <Btn s={s} primary icon="KeyRound" label={tr("generate")} onPress={() => setDialog({ kind: "generate" })} />
              <Btn s={s} icon="Import" label={tr("import")} onPress={() => setDialog({ kind: "import" })} />
            </View>
          </Empty>
        ) : null}
        {list.map((k) => {
          const open = openId === k.id;
          return (
            <View key={k.id} style={{ borderWidth: 1, borderColor: open ? s.c.accent : s.c.border, borderRadius: 4, backgroundColor: s.c.surface1 }}>
              <Pressable
                onPress={() => setOpenId(open ? null : k.id)}
                style={(state) => [s.row, { gap: 8, padding: 8, backgroundColor: isHovered(state) ? s.c.surface2 : "transparent" }]}
              >
                <Icon name={k.encrypted ? "KeySquare" : "KeyRound"} size={18} color={k.encrypted ? s.x.green : s.x.star} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.text, { fontWeight: "600" }]} numberOfLines={1}>
                    {k.name}
                  </Text>
                  <Text style={s.small} numberOfLines={1}>
                    {k.type} {k.bits ? `${k.bits} bits` : ""}
                    {k.source === "ssh-dir" ? "  -  ~/.ssh" : ""}
                    {k.encrypted ? (k.passphraseStored ? tr("passphrase_remembered") : tr("protected")) : tr("no_passphrase")}
                    {k.usedBy.length ? `  -  ${k.usedBy.length} session(s)` : ""}
                  </Text>
                </View>
                <IconBtn s={s} icon="Trash2" label={tr("delete_the_key_name", { name: k.name })} color={s.x.red} size={14} onPress={() => void remove(k)} />
                <Icon name={open ? "ChevronUp" : "ChevronDown"} size={14} color={s.c.foregroundMuted} />
              </Pressable>
              {open ? (
                <View style={{ padding: 8, paddingTop: 0, gap: 6 }}>
                  <Text style={[s.small, { fontFamily: MONO }]} selectable>
                    {k.fingerprint}
                  </Text>
                  <Text style={[s.small, { fontFamily: MONO, color: s.c.foreground }]} selectable numberOfLines={3}>
                    {k.publicKey}
                  </Text>
                  {k.usedBy.length ? <Text style={s.small}>Utilisée par : {k.usedBy.join(", ")}</Text> : null}
                  {!k.encrypted ? (
                    <Text style={[s.small, { color: s.c.statusWarning }]}>
                      {tr("key_without_a_passphrase_anyone_who_reads_this_file_can_conn")}
                    </Text>
                  ) : null}
                  <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                    <Btn s={s} compact primary icon="Upload" label="Publier" onPress={() => setDialog({ kind: "deploy", key: k, action: "publish" })} />
                    <Btn s={s} compact icon="ShieldQuestion" label={tr("verify")} onPress={() => setDialog({ kind: "deploy", key: k, action: "check" })} />
                    <Btn s={s} compact icon="ShieldX" label={tr("revoke")} onPress={() => setDialog({ kind: "deploy", key: k, action: "revoke" })} />
                    <Btn
                      s={s}
                      compact
                      icon="Copy"
                      label={tr("copy_public_key")}
                      onPress={() => void copyText(k.publicKey).then(() => toast.show(tr("public_key_copied")))}
                    />
                    {k.encrypted ? (
                      <Btn s={s} compact icon="LockKeyhole" label={k.passphraseStored ? tr("remembered") : tr("remember_the_passphrase")} onPress={() => setDialog({ kind: "passphrase", key: k })} />
                    ) : null}
                    <Btn s={s} compact danger icon="Trash2" label={tr("delete")} onPress={() => void remove(k)} />
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
        <SecurityNote s={s}>
          Les clés privées restent sur l'hôte Paseo (coffre 0700, fichiers 0600) et ne sont jamais renvoyées à l'application. Seule la clé
          publique est affichée et publiée sur les serveurs.
        </SecurityNote>
      </View>
      {dlg.shown?.kind === "generate" ? <GenerateModal s={s} open={dlg.open} onClose={() => setDialog(null)} /> : null}
      {dlg.shown?.kind === "import" ? (
        <ImportKeyModal s={s} open={dlg.open} puttygen={keys.data?.puttygen ?? false} onClose={() => setDialog(null)} />
      ) : null}
      {dlg.shown?.kind === "deploy" ? (
        <DeployModal
          s={s}
          open={dlg.open}
          keyInfo={dlg.shown.key}
          servers={servers}
          initial={dlg.shown.action}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dlg.shown?.kind === "passphrase" ? <PassphraseModal s={s} open={dlg.open} keyInfo={dlg.shown.key} onClose={() => setDialog(null)} /> : null}
    </View>
  );
}
