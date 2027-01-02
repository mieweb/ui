import SwiftUI

// Native controls use the iPhone language, independent of the page being tested.
func localized(_ english: String, _ spanish: String) -> String {
    Locale.preferredLanguages.first?.hasPrefix("es") == true ? spanish : english
}

extension MobileBuild {
    var ref: String { pr == 0 ? "main" : "PR #\(pr)" }
    var revision: String { "\(ref)  ·  \(sha.prefix(8))" }
}

private extension BuildStoreError {
    var message: String {
        switch self {
        case .configuration:
            return localized("Set a feed URL and public key when syncing iOS.", "Configura la URL y la clave pública al sincronizar iOS.")
        case .network:
            return localized("Couldn’t reach the feed. Cached builds still work.", "Sin conexión al catálogo. Puedes usar las versiones guardadas.")
        case .untrusted, .archive:
            return localized("Build verification failed. Nothing was switched.", "No se pudo verificar la versión. No se hizo ningún cambio.")
        case .incompatible:
            return localized("Requires a new iOS build", "Requiere una nueva versión de iOS")
        case .storage:
            return localized("Couldn’t save the build. Check available storage.", "No se pudo guardar la versión. Comprueba el espacio disponible.")
        }
    }
}

struct BuildPicker: View {
    let store: BuildStore
    let runtime: String
    let current: MobileBuild?
    let select: (MobileBuild?, URL?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var published: [MobileBuild] = []
    @State private var recent: [MobileBuild] = []
    @State private var error: String?
    @State private var refreshing = false
    @State private var loading: String?
    @State var search = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button { select(nil, nil) } label: {
                        HStack {
                            Label(localized("Bundled build", "Versión incluida"), systemImage: "shippingbox")
                            Spacer()
                            if current == nil { Image(systemName: "checkmark.circle.fill") }
                        }
                    }.accessibilityIdentifier("build-bundled")
                } footer: {
                    if let error {
                        Text(error).foregroundStyle(.red).accessibilityIdentifier("build-error")
                    }
                }
                Section(localized("Available builds", "Versiones disponibles")) {
                    if refreshing { ProgressView() }
                    ForEach(published.filter(matches)) { build in
                        row(build, cached: false)
                    }
                    if !refreshing && error == nil && published.filter(matches).isEmpty {
                        Text(localized("No matching builds", "Sin resultados")).foregroundStyle(.secondary)
                    }
                }
                if !recent.isEmpty {
                    Section(localized("Saved on this iPhone", "Guardadas en este iPhone")) {
                        ForEach(recent.filter(matches)) { build in row(build, cached: true) }
                    }
                }
                Text("iOS · \(runtime.dropFirst(4).prefix(12))").font(.caption.monospaced()).foregroundStyle(.secondary)
            }
            .disabled(loading != nil)
            .searchable(text: $search, prompt: localized("PR, title, author or commit", "PR, título, autor o commit"))
            .navigationTitle(localized("Choose a build", "Elegir versión"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(localized("Close", "Cerrar")) { dismiss() }.disabled(loading != nil)
                }
                ToolbarItem(placement: .primaryAction) {
                    Button { Task { await refresh() } } label: {
                        Label(localized("Refresh", "Actualizar"), systemImage: "arrow.clockwise")
                    }.accessibilityIdentifier("build-refresh").disabled(refreshing || loading != nil)
                }
            }
            .task { await refresh() }
            .interactiveDismissDisabled(loading != nil)
            .tint(Color(uiColor: .systemGreen))
        }
    }

    private func matches(_ build: MobileBuild) -> Bool {
        search.isEmpty || "\(build.ref) \(build.title) @\(build.author) \(build.sha)".localizedCaseInsensitiveContains(search)
    }

    private func row(_ build: MobileBuild, cached: Bool) -> some View {
        let compatible = build.runtime == runtime
        let id = cached ? "build-cache-\(build.pr)-\(build.sha)" : "build-pr-\(build.pr)"
        return Button {
            loading = id
            error = nil
            Task {
                defer { loading = nil }
                do {
                    let root = try await store.prepare(build)
                    select(build, root)
                } catch { show(error) }
            }
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(build.revision).font(.subheadline.monospaced().weight(.semibold))
                    Text(build.title).foregroundStyle(.primary).lineLimit(2)
                    HStack {
                        Text("@\(build.author)")
                        if let date = ISO8601DateFormatter().date(from: build.builtAt) {
                            Text(date, style: .relative)
                        }
                    }.font(.caption).foregroundStyle(.secondary)
                    if !compatible {
                        Text(BuildStoreError.incompatible.message).font(.caption).foregroundStyle(.orange)
                    }
                }
                Spacer()
                if loading == id { ProgressView() }
                else if current?.id == build.id { Image(systemName: "checkmark.circle.fill") }
                else if cached { Image(systemName: "internaldrive") }
                else { Image(systemName: "arrow.down.circle") }
            }.contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
        .disabled(!compatible)
    }

    @MainActor private func refresh() async {
        refreshing = true
        error = nil
        defer { refreshing = false }
        do {
            recent = try await store.cached()
            published = try await store.refresh()
        } catch { show(error) }
    }

    private func show(_ failure: Error) {
        let message = ((failure as? BuildStoreError) ?? .storage).message
        error = message
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}
