import { useRpc } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { serversSaveRpc, sshConfigImportRpc, sshConfigScanRpc, type Server } from "../shared/rpc";
import { useRefreshServers } from "./data";
import { useKeys } from "./keys-manager";
import { errorMessage, type Styles } from "./util";
import { Btn, Check, ErrorBox, Tabs } from "./widgets";
import { tr } from "./i18n";

const COLORS = ["", "#3b82f6", "#22c55e", "#eab308", "#f97316", "#ef4444", "#a855f7", "#14b8a6", "#64748b"];

function Field({
  s,
  label,
  value,
  onChange,
  placeholder,
  secure,
  hint,
  keyboard,
}: {
  s: Styles;
  label: string;
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  secure?: boolean;
  hint?: string;
  keyboard?: "numeric";
}) {
  return (
    <View style={{ gap: 4, flexGrow: 1, flexBasis: 220 }}>
      <Text style={s.muted}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={s.c.foregroundMuted}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={keyboard === "numeric" ? "numeric" : "default"}
        style={s.input}
      />
      {hint ? <Text style={s.small}>{hint}</Text> : null}
    </View>
  );
}

type FormTab = "basic" | "advanced" | "network" | "bookmark";

export function ServerFormModal({
  s,
  open,
  server,
  groups,
  defaultGroup,
  duplicate,
  onClose,
}: {
  s: Styles;
  open: boolean;
  server: Server | null;
  groups: string[];
  defaultGroup?: string;
  /** Save the form as a new session pre-filled from `server`. */
  duplicate?: boolean;
  onClose(): void;
}) {
  s = s.modal; // dialogs keep the Paseo theme
  const save = useRpc(serversSaveRpc);
  const refresh = useRefreshServers();
  const toast = useToast();
  const [tab, setTab] = useState<FormTab>("basic");
  const [name, setName] = useState(server ? (duplicate ? tr("name_copy", { name: server.name }) : server.name) : "");
  const [host, setHost] = useState(server?.host ?? "");
  const [port, setPort] = useState(server?.port ? String(server.port) : "22");
  const [specifyUser, setSpecifyUser] = useState(!!server?.user || !server);
  const [user, setUser] = useState(server?.user ?? "");
  const [group, setGroup] = useState(server?.group ?? defaultGroup ?? "");
  const [identityFile, setIdentityFile] = useState(server?.identityFile ?? "");
  const [jumpHost, setJumpHost] = useState(server?.jumpHost ?? "");
  const [startDir, setStartDir] = useState(server?.startDir ?? "");
  const [startCommand, setStartCommand] = useState(server?.startCommand ?? "");
  const [logSession, setLogSession] = useState(!!server?.logSession);
  const [autoReconnect, setAutoReconnect] = useState(!!server?.autoReconnect);
  const [extraArgs, setExtraArgs] = useState(server?.extraArgs ?? "");
  const [color, setColor] = useState(server?.color ?? "");
  const [password, setPassword] = useState("");
  const [removePassword, setRemovePassword] = useState(false);
  const editing = server && !duplicate ? server : null;
  const keys = useKeys();

  const mutation = useMutation({
    mutationFn: () => {
      const p = port.trim() ? Number(port) : undefined;
      if (p !== undefined && (!Number.isInteger(p) || p < 1 || p > 65535)) throw new Error(tr("invalid_port"));
      return save({
        id: editing?.id,
        name: name.trim() || (specifyUser && user.trim() ? `${user.trim()}@${host.trim()}` : host.trim()),
        host: host.trim(),
        port: p,
        user: specifyUser ? user : "",
        group,
        identityFile,
        jumpHost,
        startDir,
        startCommand,
        logSession,
        autoReconnect,
        extraArgs,
        color,
        password: removePassword ? "" : password ? password : undefined,
      });
    },
    onSuccess: () => {
      toast.show(editing ? tr("session_updated") : tr("session_created"), { variant: "success" });
      refresh();
      onClose();
    },
  });

  const title = editing ? tr("session_settings_name", { name: editing.name }) : tr("session_settings");

  return (
    <Modal title={title} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        <View style={[s.row, { gap: 10 }]}>
          <View
            style={{
              width: 64,
              alignItems: "center",
              gap: 4,
              paddingVertical: 8,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: s.c.accent,
              backgroundColor: s.x.selection,
            }}
          >
            <Icon name="SquareTerminal" size={26} color={s.x.ssh} />
            <Text style={[s.text, { fontWeight: "600" }]}>SSH</Text>
          </View>
          <Text style={[s.muted, { flex: 1 }]}>
            Session SSH ouverte dans un terminal Paseo. Le navigateur de fichiers (SFTP), le monitoring et le multi-exec partagent la
            même connexion.
          </Text>
        </View>

        <Tabs<FormTab>
          s={s}
          value={tab}
          onChange={setTab}
          options={[
            { value: "basic", label: tr("basic_ssh_settings"), icon: "Settings" },
            { value: "advanced", label: tr("advanced_ssh_settings"), icon: "Wrench" },
            { value: "network", label: tr("network"), icon: "Network" },
            { value: "bookmark", label: "Favori", icon: "Star" },
          ]}
        />

        {tab === "basic" ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
              <Field s={s} label={tr("remote_host")} value={host} onChange={setHost} placeholder={tr("m_192_168_1_10_or_a_ssh_config_alias")} />
              <View style={{ gap: 4, flexGrow: 1, flexBasis: 220 }}>
                <Check s={s} checked={specifyUser} onToggle={() => setSpecifyUser(!specifyUser)} label={tr("specify_the_user")} />
                <TextInput
                  value={user}
                  onChangeText={setUser}
                  editable={specifyUser}
                  placeholder="ubuntu"
                  placeholderTextColor={s.c.foregroundMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[s.input, { opacity: specifyUser ? 1 : 0.5 }]}
                />
              </View>
              <View style={{ gap: 4, width: 90 }}>
                <Text style={s.muted}>Port</Text>
                <TextInput value={port} onChangeText={setPort} keyboardType="numeric" style={s.input} />
              </View>
            </View>
          </View>
        ) : null}

        {tab === "advanced" ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            <View style={{ gap: 6, flexBasis: "100%" }}>
              <Field s={s} label={tr("private_key_path_on_the_paseo_host")} value={identityFile} onChange={setIdentityFile} placeholder="~/.ssh/id_ed25519" />
              {(keys.data?.keys ?? []).length ? (
                <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                  <Text style={s.small}>{tr("key_vault")}</Text>
                  {(keys.data?.keys ?? []).map((k) => (
                    <Pressable
                      key={k.id}
                      onPress={() => setIdentityFile(k.path)}
                      style={[s.row, s.button, { paddingVertical: 3, gap: 4, borderColor: identityFile === k.path ? s.c.accent : s.c.border }]}
                    >
                      <Icon name={k.encrypted ? "KeySquare" : "KeyRound"} size={12} color={s.x.star} />
                      <Text style={s.small}>{k.name}</Text>
                    </Pressable>
                  ))}
                  {identityFile ? <Btn s={s} compact label={tr("none")} onPress={() => setIdentityFile("")} /> : null}
                </View>
              ) : (
                <Text style={s.small}>{tr("add_your_keys_in_the_keys_tab_key_icon_in_the_left_bar")}</Text>
              )}
            </View>
            <Field
              s={s}
              label={editing?.hasPassword ? tr("password_saved_empty_unchanged") : tr("password_optional")}
              value={password}
              onChange={setPassword}
              secure
              hint={tr("stored_on_the_paseo_host_file_0600_and_passed_to_ssh_through")}
            />
            <Field s={s} label={tr("start_folder_cd_on_connect")} value={startDir} onChange={setStartDir} placeholder="~/projets" />
            <Field
              s={s}
              label={tr("startup_command_execute_command")}
              value={startCommand}
              onChange={setStartCommand}
              placeholder="htop   ou   tmux attach || tmux"
              hint={tr("runs_after_connecting_then_the_shell_stays_open")}
            />
            <Field s={s} label={tr("extra_ssh_options")} value={extraArgs} onChange={setExtraArgs} placeholder="-C -X -o ServerAliveCountMax=5" />
            <View style={{ gap: 6, flexBasis: "100%" }}>
              <Check
                s={s}
                checked={autoReconnect}
                onToggle={() => setAutoReconnect(!autoReconnect)}
                label={tr("auto_reconnect_if_the_session_drops_network_server_reboot")}
              />
              <Check
                s={s}
                checked={logSession}
                onToggle={() => setLogSession(!logSession)}
                label={tr("automatically_record_every_session_in_a_log_log")}
              />
            </View>
            {editing?.hasPassword ? (
              <Check s={s} checked={removePassword} onToggle={() => setRemovePassword(!removePassword)} label={tr("delete_the_saved_password")} />
            ) : null}
          </View>
        ) : null}

        {tab === "network" ? (
          <View style={{ gap: 8 }}>
            <Field s={s} label="Passerelle SSH (jump host)" value={jumpHost} onChange={setJumpHost} placeholder="user@bastion:22" />
            <Text style={s.small}>Équivalent du "Connect through SSH gateway" de MobaXterm (ssh -J).</Text>
          </View>
        ) : null}

        {tab === "bookmark" ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <Field s={s} label={tr("session_name")} value={name} onChange={setName} placeholder={host || "web-01 (Prod)"} />
              <Field s={s} label={tr("folder_subfolders_with")} value={group} onChange={setGroup} placeholder={groups[0] ?? "Prod/Web"} />
            </View>
            {groups.length ? (
              <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                {groups.map((g) => (
                  <Pressable key={g} onPress={() => setGroup(g)} style={[s.row, s.button, { paddingVertical: 3, gap: 4 }]}>
                    <Icon name="Folder" size={12} color={s.x.folder} />
                    <Text style={s.small}>{g}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ gap: 6 }}>
              <Text style={s.muted}>Couleur de l'onglet</Text>
              <View style={[s.row, { gap: 8 }]}>
                {COLORS.map((c) => (
                  <Pressable
                    key={c || "none"}
                    accessibilityLabel={c || "Aucune couleur"}
                    onPress={() => setColor(c)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: c || s.c.surface2,
                      borderWidth: color === c ? 2 : 1,
                      borderColor: color === c ? s.c.foreground : s.c.border,
                    }}
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          <Btn s={s} label={tr("cancel")} icon="X" onPress={onClose} />
          <Btn s={s} primary icon="Check" label="OK" disabled={!host.trim()} busy={mutation.isPending} onPress={() => mutation.mutate()} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

export function ImportModal({ s, open, onClose }: { s: Styles; open: boolean; onClose(): void }) {
  s = s.modal; // dialogs keep the Paseo theme
  const scan = useRpc(sshConfigScanRpc);
  const doImport = useRpc(sshConfigImportRpc);
  const refresh = useRefreshServers();
  const toast = useToast();
  const query = useQuery({ queryKey: ["ssh-manager", "scan"], queryFn: () => scan({}), enabled: open });
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const mutation = useMutation({
    mutationFn: () => doImport({ aliases: Object.keys(selected).filter((k) => selected[k]) }),
    onSuccess: (res) => {
      toast.show(tr("imported_session_s_imported", { imported: res.imported }), { variant: "success" });
      refresh();
      onClose();
    },
  });
  const candidates = query.data?.candidates ?? [];
  return (
    <Modal title={tr("import_from_ssh_config")} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content>
        {query.isLoading ? <Text style={s.muted}>Lecture...</Text> : null}
        {query.error ? <ErrorBox s={s} message={errorMessage(query.error)} /> : null}
        {!query.isLoading && candidates.length === 0 ? (
          <Text style={s.muted}>{tr("no_host_found_in_ssh_config_on_the_paseo_host")}</Text>
        ) : null}
        {candidates.map((c) => (
          <View key={c.alias} style={[s.row, { gap: 8, opacity: c.alreadyImported ? 0.5 : 1 }]}>
            <Check
              s={s}
              checked={!!selected[c.alias]}
              onToggle={() => setSelected({ ...selected, [c.alias]: !selected[c.alias] })}
            />
            <View style={{ flex: 1 }}>
              <Text style={s.text}>{c.alias}</Text>
              <Text style={s.small}>
                {[c.user ? `${c.user}@` : "", c.hostName ?? c.alias, c.port ? `:${c.port}` : "", c.jumpHost ? `  via ${c.jumpHost}` : ""].join("")}
                {c.alreadyImported ? tr("already_imported") : ""}
              </Text>
            </View>
          </View>
        ))}
        {mutation.error ? <ErrorBox s={s} message={errorMessage(mutation.error)} /> : null}
        <View style={[s.row, { gap: 8, justifyContent: "flex-end" }]}>
          <Btn s={s} label={tr("cancel")} onPress={onClose} />
          <Btn
            s={s}
            primary
            icon="Download"
            label={tr("import")}
            disabled={!Object.values(selected).some(Boolean)}
            busy={mutation.isPending}
            onPress={() => mutation.mutate()}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}
