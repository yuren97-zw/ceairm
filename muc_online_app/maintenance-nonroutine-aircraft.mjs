// Group entries are carried in the existing versioned scope array so publications,
// assessments and historical snapshots carry the same immutable member list.
const groupEntry = /^GROUP:([0-9A-F]+):([A-Z0-9_-]{1,40})$/;
const codePattern = /^[A-Z0-9_-]{1,40}$/;
const invalid = message => Object.assign(new Error(message), { status: 400 });

export function scopeCode(value) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!codePattern.test(code) && !groupEntry.test(code)) {
    throw invalid('适用范围须使用明确机型代码或已维护的机型组');
  }
  return code;
}

function parseEntry(entry) {
  const match = groupEntry.exec(entry);
  if (!match) return { code: entry };
  return { groupId: Buffer.from(match[1], 'hex').toString('utf8'), code: match[2] };
}

export function listedAircraftGroup(config, aircraftCode) {
  const code = String(aircraftCode ?? '').trim().toUpperCase();
  const groups = code ? config.groups.filter(group => group.enabled !== false && group.codes.includes(code)) : [];
  return groups.length === 1 ? groups[0] : null;
}

export function nonroutineAircraftGroup(config, groupId) {
  const group = config.groups.find(item => item.id === groupId && item.enabled !== false && item.codes.length > 0);
  if (!group) throw invalid('请选择当前可用的机型组。若没有可用组，请联系维护人员。');
  return {
    aircraftGroupId: group.id,
    aircraftGroupName: group.name,
    aircraftGroupCodes: group.codes.map(code => groupScopeCode(group.id, code)).sort()
  };
}

function groupScopeCode(id, code) {
  return scopeCode(`GROUP:${Buffer.from(id).toString('hex')}:${code}`);
}

export function resolveStandardScope(definition, config) {
  if (!definition || !Object.hasOwn(definition, 'aircraftGroupIds')) return definition;
  const { aircraftGroupIds, ...fields } = definition;
  if (!Array.isArray(aircraftGroupIds) || aircraftGroupIds.length > 100 || !Array.isArray(fields.aircraftCodes)) {
    throw invalid('适用机型组格式无效');
  }
  return {
    ...fields,
    aircraftCodes: [...fields.aircraftCodes, ...aircraftGroupIds.flatMap(id => nonroutineAircraftGroup(config, id).aircraftGroupCodes)]
  };
}

export function aircraftScopeMatches(scope, aircraftCode, config) {
  if (scope.genericAircraft === true) return !scope.aircraftCodes?.length;
  const code = String(aircraftCode ?? '').trim().toUpperCase();
  const group = config ? listedAircraftGroup(config, code) : null;
  if (!code || (config && !group)) return false;
  return (scope.aircraftCodes ?? []).some(entry => {
    const scopeEntry = parseEntry(entry);
    return scopeEntry.code === code && (!scopeEntry.groupId || scopeEntry.groupId === group?.id);
  });
}

export function sameAircraftScope(left, right) {
  if (left.genericAircraft !== right.genericAircraft || !Array.isArray(left.aircraftCodes) || !Array.isArray(right.aircraftCodes)) return false;
  return (left.genericAircraft === true || left.aircraftCodes.length > 0) &&
    JSON.stringify([...left.aircraftCodes].sort()) === JSON.stringify([...right.aircraftCodes].sort());
}

export function describeAircraftScope(scope, config) {
  if (scope.genericAircraft) return '通用';
  const labels = scope.aircraftCodes.map(entry => {
    const { code, groupId } = parseEntry(entry);
    if (!groupId) return code;
    return config.groups.find(group => group.id === groupId)?.name || `历史机型组 ${groupId}`;
  });
  return [...new Set(labels)].join('、') || '历史空白 · 待核定';
}

export function storedScopeGroups(codes) {
  return [...new Set(codes.map(entry => parseEntry(entry).groupId).filter(Boolean))];
}
