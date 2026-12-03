import React from 'react'
import MuiTable from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableHead from '@mui/material/TableHead'
import TableCell from '@mui/material/TableCell'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'

import Obj from './Obj'

export default function Table({ columns, rows, truncated, maxRows }) {
  return (
    <>
      <MuiTable>
        <TableHead>
          <TableRow>
            {columns.map((column, j) => (
              <TableCell key={`${j}-${column}`}>{column}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map((column, j) => (
                <TableCell key={j}>
                  {row[column]?.value ? (
                    <Obj value={row[column].value} id={row[column].id} />
                  ) : null}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </MuiTable>
      {truncated && (
        <Typography variant="body2" color="textSecondary" sx={{ p: 1 }}>
          Only the first {maxRows} rows are shown.
        </Typography>
      )}
    </>
  )
}
