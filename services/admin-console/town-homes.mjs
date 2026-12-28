import { AdminError } from './repository.mjs'
import { homePlan, homeWrite } from '../messaging/town-homes.js'
import { address, districtSize, districtCount } from '../../packages/digital-efund/tools/home-lots.mjs'

const conflict = '社区成员或位置已变化，请刷新后重试。'
async function load(repo, org) {
  if (!org) throw new AdminError('请选择组织。', 400)
  const plan = await homePlan(repo.db, org)
  if (!plan) throw new AdminError(conflict, 409)
  return plan
}

export async function readHomes(repo, org) {
  const { organization, revision, homes, keys } = await load(repo, org)
  return {
    organization,
    revision,
    homes: homes.map(({ id, owner, lot, private: locked }) => ({
      key: keys.get(id),
      owner,
      lot,
      ...(locked && { private: true }),
    })),
  }
}

export async function moveHome(repo, org, input) {
  if (!input || input.organizationId !== org) throw new AdminError('请核对组织。', 400)
  const { lots, homes, organization, revision, designs } = await load(repo, org)
  const { key, lot } = input
  if (input.revision !== revision || !lots.has(key)) throw new AdminError(conflict, 409)
  const from = lots.get(key)
  if (!Number.isSafeInteger(lot) || lot < 1 || lot > districtCount(homes) * districtSize || lot === from)
    throw new AdminError('请选择其他有效地块。', 400)
  const other = [...lots].find(([, n]) => n === lot)
  if (other) lots.set(other[0], from)
  lots.set(key, lot)
  const label =
    organization.name +
    ' · ' +
    homes.find((h) => h.lot === from).owner +
    ' · ' +
    address(from) +
    (other ? ' ⇄ ' : ' → ') +
    address(lot)
  await repo.mutateOrganization(
    input,
    'move-town-home',
    org,
    label,
    homeWrite(repo.db, org, revision, lots, designs),
    conflict,
  )
  return { revision: revision + 1 }
}
