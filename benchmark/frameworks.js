const frameworks = new Map([
  ['sqlite', {
    name: 'Fastify + SQLite',
    packageName: 'fastify',
    load: () => import('../examples/sqlite/profile.js'),
  }],
  ['fastify', {
    name: 'Fastify',
    packageName: 'fastify',
    load: () => import('../examples/fastify/profile.js'),
  }],
  ['express', {
    name: 'Express',
    packageName: 'express',
    load: () => import('../examples/express/profile.js'),
  }],
  ['nestjs', {
    name: 'NestJS',
    packageName: '@nestjs/core',
    load: () => import('../examples/nestjs/profile.js'),
  }],
])

export function getBenchmarkFramework(id) {
  const framework = frameworks.get(id)
  if (!framework) {
    throw new Error('Unknown benchmark framework: ' + id + '. Expected ' + [...frameworks.keys()].join(', '))
  }
  return framework
}
