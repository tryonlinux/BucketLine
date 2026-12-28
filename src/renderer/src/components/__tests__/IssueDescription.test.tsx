import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { IssueDescription } from '../IssueDescription'

describe('IssueDescription links', () => {
  it('keeps web links but strips protocol-less and file links that resolve to local or UNC paths', async () => {
    vi.mocked(window.linear.getIssueDescription).mockResolvedValueOnce({
      data: {
        description: [
          '[web](https://linear.app/x)',
          '[unc](//attacker.example/share/x.exe)',
          '[local](/Applications/Utilities/Terminal.app)',
          '[file](file:///etc/passwd)',
          '![img](//attacker.example/share/a.png)',
        ].join(' '),
      },
    })
    render(<IssueDescription issueId="i1" anchorEl={document.body} onClose={() => {}} />)

    expect((await screen.findByText('web')).getAttribute('href')).toBe('https://linear.app/x')
    for (const name of ['unc', 'local', 'file']) {
      expect(screen.getByText(name).hasAttribute('href')).toBe(false)
    }
    expect(screen.getByAltText('img').getAttribute('src') ?? '').toBe('')
  })
})
