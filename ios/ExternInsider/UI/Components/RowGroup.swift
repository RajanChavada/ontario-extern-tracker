import SwiftUI

/// The white rounded container that holds settings-style rows. Put a `RowDivider()` between rows.
struct RowGroup<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) { content }
            .padding(.horizontal, 14)
            .background(CardBackground(radius: Theme.radius.box, shadow: nil))
    }
}

struct RowDivider: View {
    var body: some View {
        Rectangle().fill(Theme.line).frame(height: 1)
    }
}

/// One row: an optional leading view, a title with an optional detail line, and a trailing view.
/// The whole row is at least 44 pt tall.
struct InfoRow<Leading: View, Trailing: View>: View {
    let title: String
    var detail: String?
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 10) {
            leading
            VStack(alignment: .leading, spacing: 1) {
                Text(title).textStyle(.row).foregroundStyle(Theme.navy)
                if let detail {
                    Text(detail).textStyle(.rowDetail).foregroundStyle(Theme.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .multilineTextAlignment(.leading)
            trailing
        }
        .padding(.vertical, 5)
        .frame(minHeight: Theme.minTap)
        .contentShape(Rectangle())
    }
}

extension InfoRow where Leading == EmptyView {
    init(title: String, detail: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.init(title: title, detail: detail, leading: { EmptyView() }, trailing: trailing)
    }
}

extension InfoRow where Leading == EmptyView, Trailing == EmptyView {
    init(title: String, detail: String? = nil) {
        self.init(title: title, detail: detail, leading: { EmptyView() }, trailing: { EmptyView() })
    }
}

/// The underlined word at the end of a row that names its action: "Open", "Add email".
struct RowAction: View {
    let title: String

    var body: some View {
        Text(title).font(.system(size: 14)).underline().foregroundStyle(Theme.ink)
    }
}
