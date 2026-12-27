import React from 'react'

const icons = {
  menu:'M1 7H23M1 16H23', close:'M4 4L20 20M4 20L20 4', more:'M2 12H22M12 2V22',
  go:'M4 20L20 4M6 4H20V18', next:'M2 12H21M14 5l7 7-7 7',
  search:'M15.2 15.2L21 21M17.2 10a7.2 7.2 0 1 1-14.4 0 7.2 7.2 0 1 1 14.4 0',
  compare:'M2 7H21L16 2M22 17H3L8 22', down:'M12 1v21m-7-7 7 7 7-7',
  file:'M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5',
}
export function Icon({name}:{name:keyof typeof icons}) {
  return <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
