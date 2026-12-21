import type { NextPage } from 'next'
import moment from 'moment'
import 'moment/locale/nb'
import VaktlagetsVakter from '../components/VaktlagetsVakter'
import { useAuth } from '../context/AuthContext'
import { hasAnyRole, ADMIN_ROLES, LEADER_ROLES } from '../utils/roles'

const Home: NextPage = () => {
    const { user } = useAuth()
    moment.locale('nb')

    if (hasAnyRole(user, [...ADMIN_ROLES, ...LEADER_ROLES])) {
        return (
            <div style={{ width: '100%' }}>
                <VaktlagetsVakter />
            </div>
        )
    }

    return <div>Du har ikke tilgang hit!</div>
}

export default Home
