// An in-renderer clock, not a history of selections. It never observes
// cell data or selected text and never asks an editor to flush. Repeated
// notifications for the same cursor are ignored. A → B → A still moves
// the clock even if both changes happen within a single millisecond.
export class CommandSelection {
  private key?: string
  private version = 0
  private changedAt = 0

  observe(sheetOrSlide?: string, address?: string, textChanged = false) {
    const key = JSON.stringify([sheetOrSlide, address])
    if (this.key !== undefined && (this.key !== key || textChanged)) {
      this.version++
      this.changedAt = Date.now()
    }
    this.key = key
  }

  snapshot() {
    return { selectionVersion: this.version, selectionChangedAt: this.changedAt }
  }
}
