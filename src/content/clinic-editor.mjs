export function toggleClinicRootCause(gameCase, componentId, checked) {
  const choices = Array.isArray(gameCase?.choices) ? gameCase.choices : [];
  const choiceIds = new Set(choices.map((choice) => choice?.id).filter((id) => typeof id === 'string'));
  if (!choiceIds.has(componentId)) return null;

  const rootIds = new Set([gameCase.rootCause, ...(Array.isArray(gameCase.rootCauses) ? gameCase.rootCauses : [])]
    .filter((id) => typeof id === 'string' && choiceIds.has(id)));
  if (checked) rootIds.add(componentId);
  else if (rootIds.size > 1) rootIds.delete(componentId);
  if (!rootIds.size) return null;

  const roots = [...rootIds];
  const primaryRoot = roots.includes(gameCase.rootCause) ? gameCase.rootCause : roots[0];
  const componentConditions = { ...(gameCase.componentConditions ?? {}) };
  for (const id of choiceIds) {
    if (rootIds.has(id)) componentConditions[id] = 'root';
    else if (componentConditions[id] === 'root') componentConditions[id] = 'complication';
  }

  return {
    ...gameCase,
    rootCause: primaryRoot,
    rootCauses: roots.filter((id) => id !== primaryRoot),
    componentConditions,
  };
}
